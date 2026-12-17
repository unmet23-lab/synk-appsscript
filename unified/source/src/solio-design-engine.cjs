'use strict';
/*
 * 솔리오 디자인 스튜디오 엔진(설계 2.2 (1), 2026-12-08).
 * - 포맷 4종(landing · webapp · mobile · slides)별 지시 + 사업계획서 정본 + 확정 브랜드 키트 + 참고 시그널로 자립형 HTML 시안을 짓는다.
 * - auditDesignSlop: 0토큰 결정적 규칙 감사(가운뎃점 · 줄표, 외부 주소, 보라 그라데이션, 3열 카드, 대비, 반응형, 자리표시자, 브랜드 주색).
 * - slopCheck: 규칙 감사 + AI 심판(가능하면 다른 회사). P1이 있거나 85점 아래면 한 번 고친다.
 * - 그림 슬롯은 [[SLOT:id]] 표시로 두고 그림 또는 맞춤 SVG로 바꿔 넣는다. 저장하는 HTML은 늘 무해화(allowEmbeddedImages)를 거친 판이다.
 * - 저장: SolioDesign/<subjectHash>/studio/ (list.json, runs/ 최대 10묶음, revisions/ 최대 20판 HTML, 총 40MB).
 */
const fs = require('./write-guard.cjs').fsp;
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const C = require('./solio-design-common.cjs');
const H = require('./office-homepage-html.cjs');

const FORMATS = Object.freeze(['landing', 'webapp', 'mobile', 'slides']);
const FORMAT_LABEL = Object.freeze({landing: '랜딩 페이지', webapp: '웹 앱과 대시보드', mobile: '모바일 화면', slides: '슬라이드'});
const MAX_RUNS = 10;
const MAX_ACTIVE_REVISIONS = 20;
const MAX_STUDIO_BYTES = 40 * 1024 * 1024;
const PASS_SCORE = 85;
const MAX_TEMPLATE_CHARS = 120_000;
const ID = /^[a-z0-9][a-z0-9-]{7,63}$/;
const DESIGN_OPTS = Object.freeze({allowEmbeddedImages: true, tidy: true});
const SLOT_MARK = /\[\[SLOT:([A-Za-z0-9_-]{1,24})\]\]/g;
const FONT_STACK = "Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui, sans-serif";
const fail = code => Object.assign(new Error(code), {code});

// ───────────── 지시 ─────────────

const FORMAT_GUIDE = Object.freeze({
  landing: ['한 페이지짜리 랜딩 페이지입니다. 첫 화면(제목, 한 문장 설명, 주 행동 단추), 문제와 해법, 상품, 근거, 마지막 행동 유도 순서를 기본으로 하되 사업에 맞게 바꿉니다.',
    '가로 1440px 데스크톱과 390px 모바일 모두에서 읽기 좋아야 합니다.'],
  webapp: ['로그인 뒤 쓰는 웹 앱 또는 대시보드 화면 하나입니다. 왼쪽이나 위쪽 탐색, 핵심 지표 카드, 표나 목록, 빈 상태와 주요 행동 단추를 실제 업무 흐름에 맞게 배치합니다.',
    '데이터는 정본에 있는 상품과 고객 맥락에 맞는 예시로 쓰되 실적 숫자처럼 보이지 않게 예시임을 알 수 있게 씁니다.'],
  mobile: ['폭 390px 모바일 앱 화면 하나입니다. 상단 바, 본문 카드나 목록, 하단 탭 또는 고정 행동 단추를 둡니다. 손가락으로 누르기 쉬운 44px 이상 단추를 씁니다.',
    '데스크톱에서는 가운데 정렬된 휴대폰 폭 화면으로 보이게 합니다.'],
  slides: ['16:9 발표 슬라이드 5장에서 7장입니다. 각 장은 section 요소 하나이고 가로 1280px, 세로 720px 비율 상자입니다. 표지, 문제, 해법, 상품, 근거, 다음 행동 순서를 기본으로 합니다.',
    '한 장에는 핵심 문장 하나와 보조 글 셋 이하만 둡니다.'],
});
const RULES = [
  '결과는 자립형 HTML 문서 하나입니다. script, iframe, form 제출, 외부 이미지, 외부 글꼴, 외부 CSS, @import를 쓰지 않습니다. 모든 CSS는 head의 style 하나에 씁니다.',
  `글꼴은 ${FONT_STACK} 순서의 시스템 글꼴만 씁니다.`,
  '한국어 문구는 담백하고 구체적으로 씁니다. 가운뎃점(·)과 줄표(—)를 쓰지 않습니다. "혁신적인", "차원이 다른" 같은 뻔한 수식어를 피합니다.',
  '확인되지 않은 실적, 매출, 고객 수, 후기 숫자를 지어내지 않습니다. 필요한 자리는 짧은 예시 문구로 두되 사실처럼 보이게 쓰지 않습니다.',
  'lorem ipsum, [회사명], Your Brand 같은 자리표시자를 남기지 않습니다.',
  '보라색 그라데이션, 모든 구역을 똑같은 3열 카드로 채우는 배치, 회색 위 연회색 글씨 같은 낮은 대비를 피합니다. 본문 글자 대비는 4.5:1 이상입니다.',
  '@media 규칙으로 모바일(최대 폭 640px) 배치를 반드시 넣습니다.',
  '그림이 필요한 자리는 최대 3곳까지 figure 요소 안에 [[SLOT:영문id]] 글자만 넣어 표시하고, imageSlots에 그 자리의 그림 설명(prompt, 영어 가능), 대체 글(alt), 비율(landscape | portrait | square)을 적습니다.',
];
const designSchema = Object.freeze({type: 'object', additionalProperties: false, required: ['title', 'html', 'sections', 'imageSlots'],
  properties: {title: {type: 'string', maxLength: 120}, html: {type: 'string', maxLength: 120000},
    sections: {type: 'array', maxItems: 16, items: {type: 'string', maxLength: 60}},
    imageSlots: {type: 'array', maxItems: 3, items: {type: 'object', additionalProperties: false, required: ['id', 'prompt', 'alt', 'aspect'],
      properties: {id: {type: 'string', maxLength: 24}, prompt: {type: 'string', maxLength: 900}, alt: {type: 'string', maxLength: 120}, aspect: {type: 'string', enum: ['landscape', 'portrait', 'square']}}}}}});
const judgeSchema = Object.freeze({type: 'object', additionalProperties: false, required: ['score', 'issues'],
  properties: {score: {type: 'integer', minimum: 0, maximum: 100}, issues: {type: 'array', maxItems: 12, items: {type: 'object', additionalProperties: false, required: ['severity', 'message'],
    properties: {severity: {type: 'string', enum: ['P1', 'P2', 'P3']}, message: {type: 'string', maxLength: 240}}}}}});

function contextBlock({canonBrief, brandKit, refs}) {
  const lines = [];
  if (canonBrief) {
    const b = canonBrief;
    const pick = (label, v) => { const t = Array.isArray(v) ? v.filter(Boolean).join(', ') : v; if (t) lines.push(`- ${label}: ${String(t).slice(0, 600)}`); };
    lines.push('사업계획서 정본:');
    pick('브랜드 이름', b.brandName || b.title?.[0]); pick('한 줄 소개', b.oneLiner); pick('업종', b.industry); pick('해결하는 문제', b.problem); pick('해법', b.solution);
    pick('상품과 서비스', b.products); pick('가격 구조', b.pricing); pick('차별점', b.differentiators); pick('확인된 근거', b.proof); pick('핵심 고객', b.targetCustomers);
    pick('고객의 고민', b.customerPain); pick('원하는 행동', b.conversionGoal); pick('유입 통로', b.channels); pick('원하는 분위기', b.brandMood); pick('말투', b.voiceTone);
    pick('핵심 시각 낱말', b.visualKeywords); pick('피하고 싶은 느낌', b.avoidStyle); pick('피할 색', b.avoidColors); pick('참고 메모', b.referenceNotes);
  }
  if (brandKit?.palette) {
    const p = brandKit.palette;
    lines.push('', '확정 브랜드 키트(반드시 이 색을 씁니다):', `- 주색 ${p.primary}, 보조색 ${p.secondary}, 강조색 ${p.accent}, 바탕 ${p.surface}, 글자 ${p.ink}`);
    if (brandKit.tagline) lines.push(`- 태그라인: ${brandKit.tagline}`);
    if (brandKit.voice) lines.push(`- 말투: ${brandKit.voice}`);
    if (brandKit.typography) lines.push(`- 서체 느낌: 제목 ${brandKit.typography.heading}, 본문 ${brandKit.typography.body}`);
    if (Array.isArray(brandKit.doList)) lines.push(`- 할 것: ${brandKit.doList.join(', ')}`);
    if (Array.isArray(brandKit.dontList)) lines.push(`- 피할 것: ${brandKit.dontList.join(', ')}`);
  }
  if (Array.isArray(refs) && refs.length) {
    lines.push('', '참고 디자인 시그널(베끼지 않고 결만 참고합니다):');
    for (const r of refs.slice(0, 4)) {
      const bits = [r.label, r.background && `바탕 ${r.background === 'dark' ? '어두움' : '밝음'}`, r.layout, Array.isArray(r.colors) && r.colors.length ? '색 ' + r.colors.slice(0, 4).join(' ') : '', Array.isArray(r.tags) ? r.tags.join(', ') : ''].filter(Boolean);
      lines.push('- ' + bits.join(', ').slice(0, 300));
    }
  }
  return lines.join('\n');
}
function buildPrompt({format, brief, canonBrief, brandKit, refs, variant}) {
  const variantText = variant === 'B' ? '시안 B: 시안 A와 다른 배치와 강조점을 고른 대담한 변주입니다. 같은 브랜드 색을 지키되 첫 화면 구도와 구역 순서를 다르게 짭니다.'
    : '시안 A: 정본의 핵심 고객과 전환 목표에 가장 곧게 맞춘 정석 시안입니다.';
  return [`당신은 한국 시장을 잘 아는 시니어 프로덕트 디자이너입니다. ${FORMAT_LABEL[format]} 시안을 HTML과 CSS로 만듭니다.`,
    ...FORMAT_GUIDE[format], variantText, '', '지킬 것:', ...RULES.map(r => '- ' + r), '',
    contextBlock({canonBrief, brandKit, refs}), '', '요청:', brief ? brief : (canonBrief ? '사업계획서 정본을 바탕으로 이 포맷의 기본 시안을 만들어 주세요.' : '이 포맷의 기본 시안을 만들어 주세요.')].join('\n');
}

// ───────────── 규칙 감사(0토큰) ─────────────

const PURPLE = /#(?:7c3aed|8b5cf6|a855f7|9333ea|6d28d9|7e22ce|a78bfa|c084fc|6366f1|4f46e5|8a2be2|9400d3|800080)\b|\b(?:purple|violet|blueviolet|darkviolet|mediumpurple|rebeccapurple)\b|hsla?\(\s*(?:2[6-9]\d|300)\b/i;
// GE13: 폼 <label>의 정상 UI 라벨(회사명 · 브랜드명)은 오탐하지 않고 실제 자리표시자 패턴만 잡는다
const PLACEHOLDER = /lorem ipsum|\byour (?:brand|company|logo)\b|\bcompany name\b|\bplaceholder\b|\b(?:TODO|TBD)\b|여기에\s*입력|샘플\s*텍스트|(?:\[\s*|\{\{\s*)(?:회사명|브랜드명)(?:\s*\]|\s*\}\})|(?:회사명|브랜드명)\s*입력|\bOOO\b|○○○|\[\[SLOT:/i;
const CLICHE = /혁신적인|차원이 다른|최고의|압도적인|게임 체인저|\bunlock\b|\belevate\b|\bseamless(?:ly)?\b|\bnext[- ]level\b|\brevolutionary\b/gi;
// GE12: 표준 CSS3/4 이름 색 + transparent
const NAMED_COLORS = Object.freeze({
  aliceblue: '#F0F8FF', antiquewhite: '#FAEBD7', aqua: '#00FFFF', aquamarine: '#7FFFD4', azure: '#F0FFFF',
  beige: '#F5F5DC', bisque: '#FFE4C4', black: '#000000', blanchedalmond: '#FFEBCD', blue: '#0000FF',
  blueviolet: '#8A2BE2', brown: '#A52A2A', burlywood: '#DEB887', cadetblue: '#5F9EA0', chartreuse: '#7FFF00',
  chocolate: '#D2691E', coral: '#FF7F50', cornflowerblue: '#6495ED', cornsilk: '#FFF8DC', crimson: '#DC143C',
  cyan: '#00FFFF', darkblue: '#00008B', darkcyan: '#008B8B', darkgoldenrod: '#B8860B', darkgray: '#A9A9A9',
  darkgreen: '#006400', darkgrey: '#A9A9A9', darkkhaki: '#BDB76B', darkmagenta: '#8B008B', darkolivegreen: '#556B2F',
  darkorange: '#FF8C00', darkorchid: '#9932CC', darkred: '#8B0000', darksalmon: '#E9967A', darkseagreen: '#8FBC8F',
  darkslateblue: '#483D8B', darkslategray: '#2F4F4F', darkslategrey: '#2F4F4F', darkturquoise: '#00CED1', darkviolet: '#9400D3',
  deeppink: '#FF1493', deepskyblue: '#00BFFF', dimgray: '#696969', dimgrey: '#696969', dodgerblue: '#1E90FF',
  firebrick: '#B22222', floralwhite: '#FFFAF0', forestgreen: '#228B22', fuchsia: '#FF00FF', gainsboro: '#DCDCDC',
  ghostwhite: '#F8F8FF', gold: '#FFD700', goldenrod: '#DAA520', gray: '#808080', green: '#008000',
  greenyellow: '#ADFF2F', grey: '#808080', honeydew: '#F0FFF0', hotpink: '#FF69B4', indianred: '#CD5C5C',
  indigo: '#4B0082', ivory: '#FFFFF0', khaki: '#F0E68C', lavender: '#E6E6FA', lavenderblush: '#FFF0F5',
  lawngreen: '#7CFC00', lemonchiffon: '#FFFACD', lightblue: '#ADD8E6', lightcoral: '#F08080', lightcyan: '#E0FFFF',
  lightgoldenrodyellow: '#FAFAD2', lightgray: '#D3D3D3', lightgreen: '#90EE90', lightgrey: '#D3D3D3', lightpink: '#FFB6C1',
  lightsalmon: '#FFA07A', lightseagreen: '#20B2AA', lightskyblue: '#87CEFA', lightslategray: '#778899', lightslategrey: '#778899',
  lightsteelblue: '#B0C4DE', lightyellow: '#FFFFE0', lime: '#00FF00', limegreen: '#32CD32', linen: '#FAF0E6',
  magenta: '#FF00FF', maroon: '#800000', mediumaquamarine: '#66CDAA', mediumblue: '#0000CD', mediumorchid: '#BA55D3',
  mediumpurple: '#9370DB', mediumseagreen: '#3CB371', mediumslateblue: '#7B68EE', mediumspringgreen: '#00FA9A', mediumturquoise: '#48D1CC',
  mediumvioletred: '#C71585', midnightblue: '#191970', mintcream: '#F5FFFA', mistyrose: '#FFE4E1', moccasin: '#FFE4B5',
  navajowhite: '#FFDEAD', navy: '#000080', oldlace: '#FDF5E6', olive: '#808000', olivedrab: '#6B8E23',
  orange: '#FFA500', orangered: '#FF4500', orchid: '#DA70D6', palegoldenrod: '#EEE8AA', palegreen: '#98FB98',
  paleturquoise: '#AFEEEE', palevioletred: '#DB7093', papayawhip: '#FFEFD5', peachpuff: '#FFDAB9', peru: '#CD853F',
  pink: '#FFC0CB', plum: '#DDA0DD', powderblue: '#B0E0E6', purple: '#800080', rebeccapurple: '#663399',
  red: '#FF0000', rosybrown: '#BC8F8F', royalblue: '#4169E1', saddlebrown: '#8B4513', salmon: '#FA8072',
  sandybrown: '#F4A460', seagreen: '#2E8B57', seashell: '#FFF5EE', sienna: '#A0522D', silver: '#C0C0C0',
  skyblue: '#87CEEB', slateblue: '#6A5ACD', slategray: '#708090', slategrey: '#708090', snow: '#FFFAFA',
  springgreen: '#00FF7F', steelblue: '#4682B4', tan: '#D2B48C', teal: '#008080', thistle: '#D8BFD8',
  tomato: '#FF6347', turquoise: '#40E0D0', violet: '#EE82EE', wheat: '#F5DEB3', white: '#FFFFFF',
  whitesmoke: '#F5F5F5', yellow: '#FFFF00', yellowgreen: '#9ACD32',
});
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
function parseAlpha(raw) {
  if (raw === undefined || raw === null || raw === '') return 1;
  const s = String(raw).trim();
  if (s.endsWith('%')) { const n = Number(s.slice(0, -1)); return Number.isFinite(n) ? clamp(n / 100, 0, 1) : null; }
  const n = Number(s);
  return Number.isFinite(n) ? clamp(n, 0, 1) : null;
}
function parseRgbChannel(raw) {
  const s = String(raw || '').trim();
  if (s.endsWith('%')) { const n = Number(s.slice(0, -1)); return Number.isFinite(n) ? clamp(Math.round(n * 2.55), 0, 255) : null; }
  const n = Number(s);
  return Number.isFinite(n) ? clamp(Math.round(n), 0, 255) : null;
}
function parseHue(raw) {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/i.exec(String(raw || '').trim());
  if (!m) return null;
  let v = Number(m[1]);
  if (!Number.isFinite(v)) return null;
  const u = (m[2] || 'deg').toLowerCase();
  if (u === 'rad') v = v * (180 / Math.PI);
  else if (u === 'grad') v = v * 0.9;
  else if (u === 'turn') v = v * 360;
  return ((v % 360) + 360) % 360;
}
/* GE12: hex(3/4/6/8) · CSS 이름 색 · transparent · rgb/rgba(쉼표 · 공백) · hsl/hsla(쉼표 · 공백) 파서 */
function parseCssColor(value) {
  const v = String(value || '').trim();
  if (!v) return null;
  const low = v.toLowerCase();
  if (low === 'transparent') return {r: 0, g: 0, b: 0, a: 0};
  if (Object.hasOwn(NAMED_COLORS, low)) {
    const h = NAMED_COLORS[low];
    return {r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16), a: 1};
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(v);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) {
      const r = parseInt(h[0] + h[0], 16), g = parseInt(h[1] + h[1], 16), b = parseInt(h[2] + h[2], 16);
      const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
      return {r, g, b, a};
    }
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return {r, g, b, a};
  }
  const rgbFn = /^rgba?\(\s*([^)]+)\s*\)$/i.exec(v);
  if (rgbFn) {
    const body = rgbFn[1].trim();
    let chs, alphaRaw;
    if (body.includes(',')) {
      const parts = body.split(',').map(x => x.trim());
      if (parts.length !== 3 && parts.length !== 4) return null;
      chs = parts.slice(0, 3); alphaRaw = parts[3];
    } else {
      const slash = body.split('/');
      if (slash.length > 2) return null;
      chs = slash[0].trim().split(/\s+/).filter(Boolean);
      if (chs.length !== 3) return null;
      alphaRaw = slash[1]?.trim();
    }
    const r = parseRgbChannel(chs[0]), g = parseRgbChannel(chs[1]), b = parseRgbChannel(chs[2]), a = parseAlpha(alphaRaw);
    if (r === null || g === null || b === null || a === null) return null;
    return {r, g, b, a};
  }
  const hslFn = /^hsla?\(\s*([^)]+)\s*\)$/i.exec(v);
  if (hslFn) {
    const body = hslFn[1].trim();
    let chs, alphaRaw;
    if (body.includes(',')) {
      const parts = body.split(',').map(x => x.trim());
      if (parts.length !== 3 && parts.length !== 4) return null;
      chs = parts.slice(0, 3); alphaRaw = parts[3];
    } else {
      const slash = body.split('/');
      if (slash.length > 2) return null;
      chs = slash[0].trim().split(/\s+/).filter(Boolean);
      if (chs.length !== 3) return null;
      alphaRaw = slash[1]?.trim();
    }
    const h = parseHue(chs[0]);
    const sm = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/.exec(chs[1] || '');
    const lm = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/.exec(chs[2] || '');
    const a = parseAlpha(alphaRaw);
    if (h === null || !sm || !lm || a === null) return null;
    const s = clamp(Number(sm[1]) / 100, 0, 1), l = clamp(Number(lm[1]) / 100, 0, 1);
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return {r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255), a};
  }
  return null;
}
const CANVAS_WHITE = Object.freeze({r: 255, g: 255, b: 255, a: 1});
function compositeOver(top, bottom) {
  const b = bottom || CANVAS_WHITE;
  if (top.a >= 1) return {r: top.r, g: top.g, b: top.b, a: 1};
  const a = top.a;
  return {r: Math.round(top.r * a + b.r * (1 - a)), g: Math.round(top.g * a + b.g * (1 - a)), b: Math.round(top.b * a + b.b * (1 - a)), a: 1};
}
const rgbToHex = c => '#' + [c.r, c.g, c.b].map(n => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const HTML_ENTITIES = Object.freeze({amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', bull: '•', rarr: '→', larr: '←', copy: '©', hellip: '…'});
function decodeHtmlEntities(s) {
  return String(s).replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, hex, dec, name) => {
    if (hex) { const cp = parseInt(hex, 16); return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m; }
    if (dec) { const cp = parseInt(dec, 10); return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m; }
    const low = name.toLowerCase();
    return Object.hasOwn(HTML_ENTITIES, low) ? HTML_ENTITIES[low] : m;
  });
}
const decodeAttr = v => v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function visibleText(html) {
  return decodeHtmlEntities(String(html).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<title[\s\S]*?<\/title>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
}
// GG11: html · body · main 태그의 인라인 style은 선택자(html/body/main)를 보존해 rootColors가 읽을 수 있게 한다
function cssOf(html) {
  const s = String(html || '');
  const blocks = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]);
  const inlineOther = [];
  for (const m of s.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
    const tag = m[1].toLowerCase();
    const sm = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2]);
    if (!sm) continue;
    const val = decodeAttr(sm[1] ?? sm[2] ?? '').replace(/[{}]/g, '').trim();
    if (!val) continue;
    if (tag === 'html' || tag === 'body' || tag === 'main') blocks.push(`${tag}{${val}}`);
    else inlineOther.push(val);
  }
  return blocks.join('\n') + (inlineOther.length ? '\n' + inlineOther.join(';') : '');
}
// ───────────── CSS 낱말 읽기(대비 검사 · React 범위 지정 공용) ─────────────

/* 주석을 빼고(문자열 안은 그대로) 규칙 나무로 읽는다. @media · @supports · @layer · @container · @document는 안쪽을 다시 읽는다 */
function stripCssComments(css) {
  let out = '', quote = null;
  const s = String(css || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { out += ch; if (ch === '\\' && i + 1 < s.length) { out += s[++i]; continue; } if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; continue; }
    if (ch === '/' && s[i + 1] === '*') { const end = s.indexOf('*/', i + 2); i = end < 0 ? s.length : end + 1; continue; }
    out += ch;
  }
  return out;
}
const NESTED_AT = /^@(?:-[a-z]+-)?(?:media|supports|layer|container|document|scope)\b/i;
function parseCss(css, depth = 0) {
  const s = depth ? String(css) : stripCssComments(css);
  const nodes = [];
  let i = 0, start = 0, quote = null, paren = 0;
  while (i < s.length) {
    const ch = s[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; i++; continue; }
    if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === ';' && !paren) { const stmt = s.slice(start, i).trim(); if (stmt) nodes.push({type: 'statement', text: stmt}); start = i + 1; }
    else if (ch === '{' && !paren) {
      const prelude = s.slice(start, i).trim();
      let d = 1, j = i + 1, q = null;
      for (; j < s.length && d > 0; j++) {
        const c = s[j];
        if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
        if (c === '"' || c === "'") q = c;
        else if (c === '{') d++;
        else if (c === '}') d--;
      }
      const body = s.slice(i + 1, d === 0 ? j - 1 : j);
      if (prelude.startsWith('@')) {
        if (NESTED_AT.test(prelude) && depth < 8) nodes.push({type: 'group', prelude, children: parseCss(body, depth + 1)});
        else nodes.push({type: 'at', prelude, body});
      } else nodes.push({type: 'rule', selector: prelude, body});
      i = j; start = j; continue;
    } else if (ch === '}') { start = i + 1; }
    i++;
  }
  const tail = s.slice(start).trim();
  if (tail && !/^[;}\s]*$/.test(tail)) nodes.push({type: 'statement', text: tail});
  return nodes;
}
/* 최상위 쉼표로 나눈다(괄호 · 대괄호 · 문자열 안 쉼표는 그대로) */
function splitTop(text, sep = ',') {
  const out = [];
  let cur = '', depth = 0, quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { cur += ch; if (ch === '\\' && i + 1 < text.length) { cur += text[++i]; continue; } if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === sep && !depth) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}
// GG8: CSS 사용자 정의 속성(--BrandInk 등)은 대소문자를 보존한다
const normProp = raw => { const p = String(raw || '').trim(); return p.startsWith('--') ? p : p.toLowerCase(); };
const declsOf = body => splitTop(String(body || ''), ';').map(d => {
  const k = d.indexOf(':');
  if (k < 0) return null;
  const prop = normProp(d.slice(0, k));
  const rawVal = d.slice(k + 1).trim();
  const important = /!important\s*$/i.test(rawVal);
  const value = rawVal.replace(/!important\s*$/i, '').trim();
  return prop && value ? {prop, value, important} : null;
}).filter(Boolean);

/* Carbon-F3 · r5 GA14 · GA15 · GA22: background-color와 background-image를 분리 해석하고, 그라데이션 레이어를 아래→위 순으로 합성해 실제 보이는 색만 얻는다 */
function extractGradients(value) {
  const s = String(value || ''), bodies = [];
  let outside = '', i = 0;
  const re = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/gi;
  for (const m of s.matchAll(re)) {
    if (m.index < i) continue;
    outside += s.slice(i, m.index) + ' ';
    let d = 1, j = m.index + m[0].length;
    while (j < s.length && d > 0) { if (s[j] === '(') d++; else if (s[j] === ')') d--; j++; }
    bodies.push(s.slice(m.index + m[0].length, d === 0 ? j - 1 : j));
    i = j;
  }
  outside += s.slice(i);
  return {bodies, outside};
}
const BG_TOK_RE = /var\([^()]*(?:\([^()]*\)[^()]*)*\)|rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}\b|\b[a-z]+\b/gi;
const TRANSPARENT_RGB = Object.freeze({r: 0, g: 0, b: 0, a: 0});
function parseBgColorDecl(resolveFn, prop, value) {
  const v = String(value || '').trim();
  if (!v) return null;
  if (prop === 'background-color') {
    const c = resolveFn(v);
    if (c) return {color: c};
    return /\bvar\(/i.test(v) ? {nonSolid: true} : null;
  }
  const {outside} = extractGradients(v);
  const cleanOut = outside.replace(/\burl\([^)]*\)/gi, ' ');
  let hasUnresolvedVar = false;
  for (const tok of cleanOut.match(BG_TOK_RE) || []) {
    const c = resolveFn(tok);
    if (c) return {color: c};
    if (/^var\(/i.test(tok)) hasUnresolvedVar = true;
  }
  return hasUnresolvedVar ? {nonSolid: true} : {color: TRANSPARENT_RGB};
}
function parseBgImageDecl(resolveFn, value) {
  const v = String(value || '').trim();
  if (!v || v.toLowerCase() === 'none') return {kind: 'none'};
  if (/\burl\(/i.test(v)) return {kind: 'nonSolid'};
  const {bodies, outside} = extractGradients(v);
  if (!bodies.length) {
    if (/\bvar\(/i.test(outside)) {
      const vars = outside.match(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/gi) || [];
      if (vars.length && vars.every(tok => !!resolveFn(tok))) return {kind: 'none'};
      return {kind: 'nonSolid'};
    }
    return {kind: 'none'};
  }
  const layers = [];
  for (const body of bodies) {
    const stops = [];
    for (const tok of body.match(BG_TOK_RE) || []) {
      const c = resolveFn(tok);
      if (c) stops.push(c);
      else if (/^var\(/i.test(tok)) return {kind: 'nonSolid'};
    }
    if (!stops.length) return {kind: 'nonSolid'};
    layers.push(stops);
  }
  return {kind: 'gradient', layers};
}
function compositeBgLayers(bgColor, bgImage, parentBg, parentComplex, parentStops) {
  let base = parentBg, complex = parentComplex, stops = parentStops;
  if (bgColor) {
    if (bgColor.nonSolid) { complex = true; stops = null; }
    else if (bgColor.color) {
      if (bgColor.color.a >= 1) { base = bgColor.color; complex = false; stops = null; }
      else if (bgColor.color.a > 0) { base = compositeOver(bgColor.color, parentBg); stops = null; }
    }
  }
  if (bgImage) {
    if (bgImage.kind === 'nonSolid') return {effBg: base, complexBg: true, bgStops: null};
    if (bgImage.kind === 'none') return {effBg: base, complexBg: complex, bgStops: null};
    if (bgImage.kind === 'gradient') {
      // CSS 페인트 순서: 마지막 레이어(바닥) → 첫 레이어(최상단). 모든 정지점이 불투명(a>=1)한 레이어는 아래 바닥색을 완전히 가린다
      let visible = complex ? null : (stops || [base]);
      for (let i = bgImage.layers.length - 1; i >= 0; i--) {
        const layer = bgImage.layers[i];
        const allOpaque = layer.every(c => c.a >= 1);
        if (allOpaque) { visible = layer; complex = false; continue; }
        if (!visible || complex) return {effBg: base, complexBg: true, bgStops: null};
        const next = [];
        for (const c of layer) {
          for (const under of visible) {
            next.push(compositeOver(c, under));
            if (next.length >= 16) break;
          }
          if (next.length >= 16) break;
        }
        visible = next;
      }
      if (!visible || !visible.length || complex) return {effBg: base, complexBg: true, bgStops: null};
      return {effBg: visible[0], complexBg: false, bgStops: visible};
    }
  }
  return {effBg: base, complexBg: complex, bgStops: stops};
}
/*
 * 본문 글자 · 바탕 추정(GD18 · GE12 · GG8 · GG13 · Carbon-F3 · GA15). :root · html의 사용자 정의 변수(--x, 대소문자 구분)를 모아 풀고,
 * html · :root < body < main 순으로 같은 무게 안에서는 !important 우선 · 뒤 선언 덮어쓰기를 따른다. @media 안 규칙은 조건부라 보지 않는다.
 * background-color와 background-image를 분리 추적해 단축 속성의 재설정 규칙을 그대로 따른다.
 */
function rootColors(css) {
  const nodes = parseCss(css);
  const ROOTISH = /^(?:html|:root)$/i;
  const rankOf = sel => {
    let rank = -1;
    for (const part of splitTop(sel).map(x => x.trim())) {
      if (ROOTISH.test(part)) rank = Math.max(rank, 0);
      else if (/^body$/i.test(part)) rank = Math.max(rank, 1);
      else if (/^main$/i.test(part)) rank = Math.max(rank, 2);
    }
    return rank;
  };
  const vars = {};
  const varMeta = {};
  for (const n of nodes) {
    if (n.type !== 'rule') continue;
    const r = rankOf(n.selector);
    if (r < 0 || r > 1) continue;
    for (const d of declsOf(n.body)) {
      if (!d.prop.startsWith('--')) continue;
      const k = d.prop.slice(2);
      const prev = varMeta[k];
      if (prev && prev.rank > r) continue;
      if (prev && prev.rank === r && prev.important && !d.important) continue;
      vars[k] = d.value;
      varMeta[k] = {rank: r, important: d.important};
    }
  }
  const resolve = (value, depth = 0) => {
    if (depth > 6) return null;
    const v = String(value || '').trim();
    const parsed = parseCssColor(v);
    if (parsed) return parsed;
    const ref = /^var\(\s*--([\w-]+)\s*(?:,\s*(.+))?\)$/i.exec(v);
    if (ref) {
      if (vars[ref[1]] !== undefined) { const got = resolve(vars[ref[1]], depth + 1); if (got) return got; }
      return ref[2] ? resolve(ref[2], depth + 1) : null;
    }
    return null;
  };
  const fgByRank = [null, null, null];
  const bgColorByRank = [null, null, null];
  const bgImageByRank = [null, null, null];
  for (const n of nodes) {
    if (n.type !== 'rule') continue;
    const r = rankOf(n.selector);
    if (r < 0) continue;
    for (const d of declsOf(n.body)) {
      if (d.prop === 'color') {
        const c = resolve(d.value);
        if (c && (!fgByRank[r]?.important || d.important)) fgByRank[r] = {color: c, important: d.important};
      } else if (d.prop === 'background-color') {
        const parsed = parseBgColorDecl(resolve, d.prop, d.value);
        if (parsed && (!bgColorByRank[r]?.important || d.important)) bgColorByRank[r] = {...parsed, important: d.important};
      } else if (d.prop === 'background-image') {
        const parsed = parseBgImageDecl(resolve, d.value);
        if (parsed && (!bgImageByRank[r]?.important || d.important)) bgImageByRank[r] = {...parsed, important: d.important};
      } else if (d.prop === 'background') {
        const bc = parseBgColorDecl(resolve, d.prop, d.value);
        const bi = parseBgImageDecl(resolve, d.value);
        if (bc && (!bgColorByRank[r]?.important || d.important)) bgColorByRank[r] = {...bc, important: d.important};
        if (bi && (!bgImageByRank[r]?.important || d.important)) bgImageByRank[r] = {...bi, important: d.important};
      }
    }
  }
  let effBg = null, complexBg = false, bgStops = null;
  for (let r = 0; r < 3; r++) {
    if (!bgColorByRank[r] && !bgImageByRank[r]) continue;
    const next = compositeBgLayers(bgColorByRank[r], bgImageByRank[r], effBg || CANVAS_WHITE, complexBg, bgStops);
    effBg = next.complexBg ? null : next.effBg;
    complexBg = next.complexBg;
    bgStops = next.bgStops;
  }
  const topFg = fgByRank[2]?.color || fgByRank[1]?.color || fgByRank[0]?.color || null;
  const effFg = topFg ? compositeOver(topFg, effBg || CANVAS_WHITE) : null;
  return {fg: effFg ? rgbToHex(effFg) : null, bg: effBg ? rgbToHex(effBg) : null};
}
const RECOMMEND = Object.freeze({
  MIDDOT_DASH: '가운뎃점과 줄표를 쉼표나 마침표로 바꿉니다.',
  EXTERNAL_RESOURCE: '외부 주소에서 그림이나 글꼴을 불러오지 않고 내장 SVG나 시스템 글꼴을 씁니다.',
  EXTERNAL_LINK: '외부 링크는 꼭 필요한 곳만 남깁니다.',
  PURPLE_GRADIENT: '보라색 그라데이션 대신 브랜드 주색과 차분한 단색 바탕을 씁니다.',
  THREE_CARD_GRID: '모든 구역을 3열 카드로 채우지 말고 구역마다 배치를 바꿉니다.',
  LOW_CONTRAST: '본문 글자와 바탕의 대비를 4.5:1 이상으로 올립니다.',
  NO_MEDIA_QUERY: '640px 이하 모바일 배치를 @media 규칙으로 넣습니다.',
  PLACEHOLDER: '자리표시자를 실제 사업 문구로 바꿉니다.',
  BRAND_PRIMARY_MISSING: '확정 브랜드 키트의 주색을 단추나 강조에 씁니다.',
  BRAND_NAME_MISSING: '정본의 브랜드 이름을 첫 화면에 보이게 넣습니다.',
  AVOID_COLOR_USED: '정본에서 피하기로 한 색을 뺍니다.',
  GENERIC_COPY: '뻔한 수식어 대신 고객이 얻는 구체적인 이득을 씁니다.',
  EMPTY: '본문이 비어 있습니다. 다시 생성합니다.',
});
const PENALTY = Object.freeze({P1: 15, P2: 8, P3: 3});
const THREE_COL_GRID_VAL = /^(?:repeat\(\s*3\s*,|(?:1fr\s+){2}1fr\b|(?:minmax\([^)]*\)\s*){3})/i;
const THREE_COL_GRID_RE = /grid-template-columns\s*:\s*(?:repeat\(\s*3\s*,|(?:1fr\s+){2}1fr\b|(?:minmax\([^)]*\)\s*){3})/gi;
const RESPONSIVE_WIDTH = /(?:(?:max|min)-width|\(\s*width\s*(?:<=|>=|<|>|=)|(?:<=|>=|<|>|=)\s*width\b)/i;
// GF10 · r5 GA43: 리소스 속성(src · poster · data · srcset · link/svg href · SVG url() 페인트/참조 속성)과 CSS url()/@import에서 내장 data:와 문서 내부 # 참조만 자립형으로 인정한다
const SVG_URL_ATTRS = new Set(['fill', 'stroke', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end']);
function hasExternalResource(src, css) {
  const cleanCss = stripCssComments(css);
  if (/@import\b/i.test(cleanCss)) return true;
  for (const m of cleanCss.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s"']+))\s*\)/gi)) {
    const u = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (u && !u.startsWith('#') && !/^data:/i.test(u)) return true;
  }
  const htmlOnly = String(src || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  for (const tm of htmlOnly.matchAll(/<([a-z][a-z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    const tag = tm[1].toLowerCase();
    for (const am of tm[2].matchAll(/\s+([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      const name = am[1].toLowerCase(), raw = am[2] ?? am[3] ?? am[4];
      if (raw === undefined) continue;
      const val = decodeAttr(raw).trim();
      if (!val) continue;
      if (name === 'src' || name === 'poster' || name === 'data' || (tag === 'link' && name === 'href')) {
        if (!/^data:/i.test(val)) return true;
      } else if (name === 'srcset') {
        if (val.replace(/data:[^\s,]*,[^\s,]*(?:\s+[^\s,]+)?/gi, '').replace(/[\s,]+/g, '')) return true;
      } else if (name === 'xlink:href' || (name === 'href' && ['image', 'use', 'feimage'].includes(tag))) {
        if (!val.startsWith('#') && !/^data:/i.test(val)) return true;
      } else if (SVG_URL_ATTRS.has(name) && /\burl\(/i.test(val)) {
        for (const um of val.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s"']+))\s*\)/gi)) {
          const u = (um[1] ?? um[2] ?? um[3] ?? '').trim();
          if (u && !u.startsWith('#')) return true;
        }
      }
    }
  }
  return false;
}
// GG18 · GF9: print · speech · not screen · not all 전용 @media는 건너뛰고 자식 @media로도 내려가지 않는다
function hasResponsiveMedia(css) {
  const walk = nodes => {
    for (const n of nodes) {
      if (n.type !== 'group') continue;
      if (/^@media\b/i.test(n.prelude)) {
        const screenQueries = splitTop(n.prelude.replace(/^@media\b/i, ''), ',')
          .map(q => q.trim())
          .filter(q => q && !/^(?:only\s+)?(?:print|speech)\b/i.test(q) && !/^not\s+(?:screen|all)\b/i.test(q));
        if (!screenQueries.length) continue;
        if (screenQueries.some(q => RESPONSIVE_WIDTH.test(q))) return true;
      }
      if (walk(n.children)) return true;
    }
    return false;
  };
  return walk(parseCss(css));
}
const CONTRAST_VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const BLACK_RGB = Object.freeze({r: 0, g: 0, b: 0, a: 1});
function matchNth(expr, idx) {
  const s = String(expr || '').replace(/\s+/g, '').toLowerCase();
  if (s === 'odd') return idx % 2 === 1;
  if (s === 'even') return idx % 2 === 0;
  if (/^[+-]?\d+$/.test(s)) return idx === Number(s);
  const m = /^([+-]?\d*)n([+-]\d+)?$/.exec(s);
  if (!m) return false;
  const a = m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1]);
  const b = m[2] ? Number(m[2]) : 0;
  if (a === 0) return idx === b;
  const diff = idx - b;
  return diff % a === 0 && diff / a >= 0;
}
function parseSimpleSel(raw) {
  let rest = raw.trim(), tag = null, id = null, isRoot = false;
  if (!rest) return null;
  const classes = [], attrs = [], pseudos = [];
  const tm = /^([a-z][a-z0-9-]*|\*)/i.exec(rest);
  if (tm) { tag = tm[1].toLowerCase(); rest = rest.slice(tm[0].length); }
  while (rest) {
    if (/^:root\b/i.test(rest)) { isRoot = true; rest = rest.slice(5); continue; }
    const pm = /^:(first-child|last-child|only-child|first-of-type|last-of-type|only-of-type)\b/i.exec(rest);
    if (pm) { pseudos.push({k: pm[1].toLowerCase()}); rest = rest.slice(pm[0].length); continue; }
    const nm = /^:(nth-child|nth-of-type)\(([^)]+)\)/i.exec(rest);
    if (nm) { pseudos.push({k: nm[1].toLowerCase(), arg: nm[2]}); rest = rest.slice(nm[0].length); continue; }
    const cm = /^\.([A-Za-z_-][A-Za-z0-9_-]*)/.exec(rest);
    if (cm) { classes.push(cm[1]); rest = rest.slice(cm[0].length); continue; }
    const im = /^#([A-Za-z_-][A-Za-z0-9_-]*)/.exec(rest);
    if (im) { id = im[1]; rest = rest.slice(im[0].length); continue; }
    const am = /^\[([A-Za-z_-][A-Za-z0-9_-]*)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/.exec(rest);
    if (am) { attrs.push({name: am[1].toLowerCase(), val: am[2] ?? am[3] ?? am[4] ?? null}); rest = rest.slice(am[0].length); continue; }
    return null;
  }
  return {tag, id, classes, attrs, pseudos, isRoot, s0: id ? 1 : 0, s1: classes.length + attrs.length + pseudos.length + (isRoot ? 1 : 0), s2: tag && tag !== '*' ? 1 : 0};
}
function parseSelChain(sel) {
  const s = sel.trim();
  if (!s) return null;
  const tokens = [];
  let cur = '', br = 0, par = 0, q = null;
  const flush = () => { if (cur.trim()) tokens.push(cur.trim()); cur = ''; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '[') { br++; cur += ch; continue; }
    if (ch === ']') { br = Math.max(0, br - 1); cur += ch; continue; }
    if (ch === '(') { par++; cur += ch; continue; }
    if (ch === ')') { par = Math.max(0, par - 1); cur += ch; continue; }
    if (!br && !par && (ch === '+' || ch === '~')) return null;
    if (!br && !par && ch === '>') { flush(); tokens.push('>'); continue; }
    if (!br && !par && /\s/.test(ch)) { flush(); if (tokens.length && tokens.at(-1) !== '>' && tokens.at(-1) !== ' ') tokens.push(' '); continue; }
    cur += ch;
  }
  flush();
  while (tokens.at(-1) === ' ') tokens.pop();
  const parts = [];
  let s0 = 0, s1 = 0, s2 = 0, comb = null;
  for (const t of tokens) {
    if (t === '>' || t === ' ') { if (t === '>' || comb === null) comb = t; continue; }
    const p = parseSimpleSel(t);
    if (!p) return null;
    s0 += p.s0; s1 += p.s1; s2 += p.s2;
    parts.push({comb, p});
    comb = null;
  }
  return parts.length ? {parts, s0, s1, s2} : null;
}
function matchSimple(el, p) {
  if (p.isRoot && el.tag !== 'html') return false;
  if (p.tag && p.tag !== '*' && el.tag !== p.tag) return false;
  if (p.id && el.id !== p.id) return false;
  for (const c of p.classes) if (!el.classes.has(c)) return false;
  for (const a of p.attrs) {
    if (!Object.hasOwn(el.attrs, a.name)) return false;
    if (a.val !== null && el.attrs[a.name] !== a.val) return false;
  }
  for (const ps of p.pseudos || []) {
    if (ps.k === 'first-child' && el.childIndex !== 1) return false;
    if (ps.k === 'last-child' && el.childIndex !== el.siblingCount) return false;
    if (ps.k === 'only-child' && el.siblingCount !== 1) return false;
    if (ps.k === 'first-of-type' && el.typeIndex !== 1) return false;
    if (ps.k === 'last-of-type' && el.typeIndex !== el.typeCount) return false;
    if (ps.k === 'only-of-type' && el.typeCount !== 1) return false;
    if (ps.k === 'nth-child' && !matchNth(ps.arg, el.childIndex)) return false;
    if (ps.k === 'nth-of-type' && !matchNth(ps.arg, el.typeIndex)) return false;
  }
  return true;
}
function matchChain(stack, parts) {
  const go = (si, pi) => {
    if (si < 0 || !matchSimple(stack[si], parts[pi].p)) return false;
    if (pi === 0) return true;
    if (parts[pi].comb === '>') return go(si - 1, pi - 1);
    for (let k = si - 1; k >= 0; k--) if (go(k, pi - 1)) return true;
    return false;
  };
  return go(stack.length - 1, parts.length - 1);
}
// GF8 · Carbon-F3 · r5 GA14 · GA15 · GA42: 요소 · 구조 의사 클래스 · background-color/image 분리 · 보이는 최악 대비 기준으로 본문 · 단추 대비를 잰다
function auditContrast(src, css) {
  const styleCss = [...String(src || '').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n');
  const rules = [];
  let ord = 0;
  for (const n of parseCss(styleCss)) {
    if (n.type !== 'rule') continue;
    const decls = declsOf(n.body).filter(d => d.prop.startsWith('--') || ['color', 'background', 'background-color', 'background-image', 'display', 'visibility', 'opacity'].includes(d.prop));
    if (!decls.length) continue;
    for (const raw of splitTop(n.selector)) {
      const ch = parseSelChain(raw);
      if (ch) rules.push({...ch, decls, ord: ++ord});
    }
  }
  const beats = (a, b) => !b || (a.imp !== b.imp ? a.imp > b.imp : a.inl !== b.inl ? a.inl > b.inl : a.s0 !== b.s0 ? a.s0 > b.s0 : a.s1 !== b.s1 ? a.s1 > b.s1 : a.s2 !== b.s2 ? a.s2 > b.s2 : a.ord >= b.ord);
  const resolveIn = (vars, val, depth = 0) => {
    if (depth > 6) return null;
    const v = String(val || '').trim();
    const parsed = parseCssColor(v);
    if (parsed) return parsed;
    const ref = /^var\(\s*--([\w-]+)\s*(?:,\s*(.+))?\)$/i.exec(v);
    if (!ref) return null;
    if (vars[ref[1]] !== undefined) { const g = resolveIn(vars, vars[ref[1]], depth + 1); if (g) return g; }
    return ref[2] ? resolveIn(vars, ref[2], depth + 1) : null;
  };
  // 1단계: 경량 요소 나무를 만들어 형제 순번(:first-child · :last-child · :nth-child 등)을 정확히 계산한다
  const htmlStr = String(src || '').replace(/<!--[\s\S]*?-->|<head[\s\S]*?<\/head>|<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/gi, '');
  const mkNode = (tag, attrs) => ({tag, id: attrs.id || '', classes: new Set(String(attrs.class || '').trim().split(/\s+/).filter(Boolean)), attrs, children: [], hasText: false, childIndex: 1, siblingCount: 1, typeIndex: 1, typeCount: 1});
  const docRoot = mkNode('#doc', {});
  const buildStack = [docRoot];
  const appendEl = (tag, attrs) => {
    const node = mkNode(tag, attrs);
    buildStack.at(-1).children.push(node);
    buildStack.push(node);
    return node;
  };
  if (!/<html\b/i.test(htmlStr)) appendEl('html', {});
  if (!/<body\b/i.test(htmlStr)) appendEl('body', {});
  for (const m of htmlStr.matchAll(/<(\/?)([a-z][a-z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)(\/?)>|([^<]+)/gi)) {
    if (m[5] !== undefined) { if (decodeHtmlEntities(m[5]).trim()) buildStack.at(-1).hasText = true; continue; }
    const closing = m[1] === '/', tag = m[2].toLowerCase(), self = !!m[4];
    if (closing) { for (let i = buildStack.length - 1; i >= 1; i--) if (buildStack[i].tag === tag) { buildStack.length = i; break; } continue; }
    const attrs = parseTagAttrs(m[3]);
    const node = appendEl(tag, attrs);
    if (tag === 'input' && ['submit', 'button'].includes((attrs.type || '').toLowerCase()) && attrs.value?.trim()) node.hasText = true;
    if (self || CONTRAST_VOID.has(tag)) buildStack.pop();
  }
  const indexChildren = parent => {
    const totals = Object.create(null), seen = Object.create(null);
    for (const c of parent.children) totals[c.tag] = (totals[c.tag] || 0) + 1;
    parent.children.forEach((c, i) => {
      c.childIndex = i + 1;
      c.siblingCount = parent.children.length;
      c.typeIndex = (seen[c.tag] = (seen[c.tag] || 0) + 1);
      c.typeCount = totals[c.tag];
      indexChildren(c);
    });
  };
  indexChildren(docRoot);
  // 2단계: 나무를 위→아래로 걸으며 background-color · background-image 분리 계산 및 대비 검사
  const compute = (stack, parent) => {
    const el = stack.at(-1), win = {}, varWin = {};
    const apply = (decls, meta) => {
      for (const d of decls) {
        const rec = {...meta, imp: d.important ? 1 : 0, value: d.value, prop: d.prop};
        if (d.prop.startsWith('--')) { const k = d.prop.slice(2); if (beats(rec, varWin[k])) varWin[k] = rec; }
        else if (d.prop === 'background') {
          if (beats(rec, win.bgColor)) win.bgColor = rec;
          if (beats(rec, win.bgImage)) win.bgImage = rec;
        } else if (d.prop === 'background-color') {
          if (beats(rec, win.bgColor)) win.bgColor = rec;
        } else if (d.prop === 'background-image') {
          if (beats(rec, win.bgImage)) win.bgImage = rec;
        } else if (beats(rec, win[d.prop])) win[d.prop] = rec;
      }
    };
    for (const r of rules) if (matchChain(stack, r.parts)) apply(r.decls, {inl: 0, s0: r.s0, s1: r.s1, s2: r.s2, ord: r.ord});
    if (el.attrs.style) apply(declsOf(el.attrs.style), {inl: 1, s0: 0, s1: 0, s2: 0, ord: ++ord});
    const vars = Object.keys(varWin).length ? {...parent.vars} : parent.vars;
    for (const [k, rec] of Object.entries(varWin)) vars[k] = rec.value;
    const resFn = v => resolveIn(vars, v);
    const hidden = parent.hidden || Object.hasOwn(el.attrs, 'hidden') || win.display?.value.toLowerCase() === 'none' || win.visibility?.value.toLowerCase() === 'hidden' || win.opacity?.value === '0';
    const bgColor = win.bgColor ? parseBgColorDecl(resFn, win.bgColor.prop, win.bgColor.value) : null;
    const bgImage = win.bgImage ? parseBgImageDecl(resFn, win.bgImage.value) : null;
    const {effBg, complexBg, bgStops} = compositeBgLayers(bgColor, bgImage, parent.effBg, parent.complexBg, parent.bgStops);
    let fgColor = parent.fgColor, complexFg = parent.complexFg;
    if (win.color && win.color.value.toLowerCase() !== 'inherit') {
      const c = resFn(win.color.value);
      if (c) { fgColor = c; complexFg = false; }
      else if (/\bvar\(/i.test(win.color.value)) complexFg = true;
    }
    return {...el, vars, hidden, effBg, complexBg, bgStops, fgColor, complexFg};
  };
  const baseParent = {vars: {}, hidden: false, effBg: CANVAS_WHITE, complexBg: false, bgStops: null, fgColor: BLACK_RGB, complexFg: false};
  let worst = null, checked = 0, lastBody = null;
  const checkNode = st => {
    if (!st || st.hidden || st.complexBg || st.complexFg) return;
    checked++;
    const bgList = st.bgStops?.length ? st.bgStops : [st.effBg];
    for (const stop of bgList) {
      const fgHex = rgbToHex(compositeOver(st.fgColor, stop)), bgHex = rgbToHex(stop);
      const ratio = contrast(fgHex, bgHex);
      if (ratio < 4.5 && (!worst || ratio < worst.ratio)) worst = {ratio, fg: fgHex, bg: bgHex};
    }
  };
  const walkDom = (node, stack, parent) => {
    const st = compute([...stack, node], parent);
    if (node.tag === 'body') lastBody = st;
    if (node.hasText) checkNode(st);
    const nextStack = [...stack, st];
    for (const ch of node.children) walkDom(ch, nextStack, st);
  };
  for (const ch of docRoot.children) walkDom(ch, [], baseParent);
  if (worst) return worst;
  if (!checked && lastBody) checkNode(lastBody);
  void css;
  return worst;
}
// GG15: CSS 3열 그리드 정의 수와 해당 클래스를 쓰는 HTML 요소 수를 모두 센다
function countThreeColGrids(src, css) {
  const defCount = (css.match(THREE_COL_GRID_RE) || []).length;
  const threeColClasses = new Set();
  const walk = nodes => {
    for (const n of nodes) {
      if (n.type === 'group') { walk(n.children); continue; }
      if (n.type !== 'rule') continue;
      if (!declsOf(n.body).some(d => d.prop === 'grid-template-columns' && THREE_COL_GRID_VAL.test(d.value))) continue;
      for (const sel of splitTop(n.selector)) {
        const m = /(?:^|[\s>+~])(?:[a-z][a-z0-9]*)?\.([A-Za-z_-][A-Za-z0-9_-]*)$/i.exec(sel.trim());
        if (m) threeColClasses.add(m[1]);
      }
    }
  };
  walk(parseCss(css));
  let elemCount = 0;
  for (const m of src.matchAll(/<[a-z][a-z0-9]*\b([^>]*)>/gi)) {
    const attrs = m[1];
    let hit = false;
    if (threeColClasses.size) {
      const cm = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      if (cm) {
        const cls = decodeAttr(cm[1] ?? cm[2] ?? '').trim().split(/\s+/).filter(Boolean);
        if (cls.some(c => threeColClasses.has(c))) hit = true;
      }
    }
    if (!hit) {
      const sm = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      if (sm) {
        THREE_COL_GRID_RE.lastIndex = 0;
        if (THREE_COL_GRID_RE.test(decodeAttr(sm[1] ?? sm[2] ?? ''))) hit = true;
      }
    }
    if (hit) elemCount++;
  }
  return Math.max(defCount, elemCount);
}
// GG16: hex · rgb/rgba · hsl/hsla · CSS 이름 색을 모두 #RRGGBB 집합으로 모은다
function usedColorsOf(css) {
  const used = new Set();
  const scanVal = val => {
    const clean = String(val || '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ' ');
    for (const m of clean.matchAll(/rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}\b|(?<![A-Za-z0-9_-])[a-z]+(?![A-Za-z0-9_-])/gi)) {
      const c = parseCssColor(m[0]);
      if (c && c.a > 0) used.add(rgbToHex(c));
    }
  };
  const walk = nodes => {
    for (const n of nodes) {
      if (n.type === 'group') { walk(n.children); continue; }
      if (n.type === 'at') { walk(parseCss(n.body, 1)); continue; }
      const body = n.type === 'rule' ? n.body : n.type === 'statement' ? n.text : '';
      if (!body) continue;
      for (const d of declsOf(body)) scanVal(d.value);
    }
  };
  walk(parseCss(css));
  return used;
}
function auditDesignSlop(html, {format = 'landing', brandKit = null, canon = null} = {}) {
  const issues = [];
  const add = (severity, code, message) => issues.push({severity, code, message});
  const src = H.stripEmbeddedImages(String(html || ''), 'data:image/png;base64,');
  const text = visibleText(src);
  const css = cssOf(src);
  if (!text.trim()) add('P1', 'EMPTY', '보이는 글이 없습니다.');
  if (/[·•—]|&middot;|&mdash;/.test(text)) add('P2', 'MIDDOT_DASH', '가운뎃점이나 줄표가 화면 문구에 있습니다.');
  if (hasExternalResource(src, css)) add('P1', 'EXTERNAL_RESOURCE', '외부 주소의 그림, 글꼴이나 CSS를 불러옵니다.');
  else if ((src.match(/\shref="https?:\/\//gi) || []).length > 6) add('P3', 'EXTERNAL_LINK', '외부 링크가 많습니다.');
  const gradients = css.match(/(?:linear|radial|conic)-gradient\([^;{}]*\)/gi) || [];
  if (gradients.filter(g => PURPLE.test(g)).length >= 1) add('P2', 'PURPLE_GRADIENT', '보라색 계열 그라데이션이 있습니다.');
  if (countThreeColGrids(src, css) >= 3) add('P2', 'THREE_CARD_GRID', '같은 3열 카드 배치가 여러 구역에 반복됩니다.');
  const lowContrast = auditContrast(src, css);
  if (lowContrast) add('P1', 'LOW_CONTRAST', `본문 글자(${lowContrast.fg})와 바탕(${lowContrast.bg})의 대비가 4.5:1에 못 미칩니다.`);
  if (format !== 'slides' && !hasResponsiveMedia(css)) add('P1', 'NO_MEDIA_QUERY', '모바일 배치를 위한 @media 규칙이 없습니다.');
  if (PLACEHOLDER.test(text) || /\[\[SLOT:/.test(src)) add('P1', 'PLACEHOLDER', '자리표시자가 남아 있습니다.');
  const primary = brandKit?.palette?.primary;
  const avoid = String(canon?.avoidColors ?? canon?.taste?.avoidColors ?? '');
  const avoidHex = [...avoid.matchAll(/rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}\b/gi)]
    .map(m => parseCssColor(m[0])).filter(c => c && c.a > 0).map(rgbToHex);
  const needUsed = (typeof primary === 'string' && /^#[0-9a-f]{6}$/i.test(primary)) || avoidHex.length > 0;
  const used = needUsed ? usedColorsOf(css) : null;
  if (typeof primary === 'string' && /^#[0-9a-f]{6}$/i.test(primary)) {
    if (!used.has(primary.toUpperCase())) add('P2', 'BRAND_PRIMARY_MISSING', `브랜드 주색 ${primary.toUpperCase()}이 쓰이지 않았습니다.`);
  }
  // GE15 · GG17: canon.brandName · canon.identity.brandName · canon.title[0] 모두 확인(엔티티 복원된 텍스트 기준)
  const brandName = (typeof canon?.brandName === 'string' && canon.brandName.trim())
    || (typeof canon?.identity?.brandName === 'string' && canon.identity.brandName.trim())
    || (Array.isArray(canon?.title) && typeof canon.title[0] === 'string' ? canon.title[0].trim() : '');
  if (brandName.length >= 1 && !text.includes(brandName)) add('P2', 'BRAND_NAME_MISSING', '정본의 브랜드 이름이 화면에 없습니다.');
  if (avoidHex.length) {
    if (avoidHex.some(h => used.has(h))) add('P2', 'AVOID_COLOR_USED', '피하기로 한 색이 쓰였습니다.');
  }
  const cliches = (text.match(CLICHE) || []).length;
  if (cliches >= 2) add('P3', 'GENERIC_COPY', '뻔한 수식어가 여러 번 나옵니다.');
  const score = Math.max(0, Math.min(100, 100 - issues.reduce((n, i) => n + PENALTY[i.severity], 0)));
  return {score, issues, recommendations: [...new Set(issues.map(i => RECOMMEND[i.code]).filter(Boolean))]};
}

// ───────────── React 변환(GE8 · GE9 · GE10 · GE16) ─────────────

const ATTR_MAP = Object.freeze({
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly',
  colspan: 'colSpan', rowspan: 'rowSpan', maxlength: 'maxLength', minlength: 'minLength',
  datetime: 'dateTime', autocomplete: 'autoComplete', inputmode: 'inputMode',
  spellcheck: 'spellCheck', contenteditable: 'contentEditable', srcset: 'srcSet',
  crossorigin: 'crossOrigin', referrerpolicy: 'referrerPolicy', enctype: 'encType',
  cellpadding: 'cellPadding', cellspacing: 'cellSpacing', autofocus: 'autoFocus',
  novalidate: 'noValidate', playsinline: 'playsInline', autoplay: 'autoPlay',
  formnovalidate: 'formNoValidate', allowfullscreen: 'allowFullScreen',
  ismap: 'isMap', nomodule: 'noModule',
  viewbox: 'viewBox', preserveaspectratio: 'preserveAspectRatio',
  gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform',
  clippathunits: 'clipPathUnits', patternunits: 'patternUnits', filterunits: 'filterUnits',
  stddeviation: 'stdDeviation', maskunits: 'maskUnits', spreadmethod: 'spreadMethod',
  markerwidth: 'markerWidth', markerheight: 'markerHeight', refx: 'refX', refy: 'refY',
  'xlink:href': 'xlinkHref', 'xmlns:xlink': 'xmlnsXlink', 'xml:space': 'xmlSpace',
});
// GE8 · Carbon-F4: React 숫자 · 불리언 속성과 SVG 대소문자 태그를 정확히 변환한다
const NUMERIC_JSX_ATTRS = new Set(['colSpan', 'rowSpan', 'tabIndex', 'rows', 'cols', 'maxLength', 'minLength', 'size', 'span', 'start']);
const BOOL_JSX_ATTRS = new Set(['checked', 'disabled', 'open', 'hidden', 'readonly', 'selected', 'reversed', 'required', 'multiple', 'autofocus', 'novalidate', 'controls', 'loop', 'muted', 'playsinline', 'autoplay', 'defer', 'async', 'allowfullscreen', 'formnovalidate', 'inert', 'ismap', 'nomodule', 'default']);
const SVG_TAGS = Object.freeze({
  lineargradient: 'linearGradient', radialgradient: 'radialGradient', clippath: 'clipPath',
  textpath: 'textPath', foreignobject: 'foreignObject', fegaussianblur: 'feGaussianBlur',
  fedropshadow: 'feDropShadow', fecolormatrix: 'feColorMatrix', feblend: 'feBlend',
  feoffset: 'feOffset', femerge: 'feMerge', femergenode: 'feMergeNode',
  feflood: 'feFlood', fecomposite: 'feComposite',
});
const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'wbr', 'source', 'track']);
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const jsString = s => JSON.stringify(s);
function collectSvgIds(markup, suffix) {
  const map = new Map();
  if (!suffix || !/<svg\b/i.test(markup)) return map;
  let depth = 0;
  for (const m of String(markup).matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:="[^"]*")?)*)\s*(\/?)>/g)) {
    const closing = m[1] === '/', tag = m[2].toLowerCase(), self = !!m[4];
    if (closing) { if (tag === 'svg' && depth > 0) depth--; continue; }
    if (tag === 'svg' && !self) depth++;
    if (depth > 0 || (tag === 'svg' && self)) {
      for (const a of m[3].matchAll(/\s+id="([^"]+)"/gi)) {
        const id = decodeAttr(a[1]).trim();
        if (id && !map.has(id)) map.set(id, id.endsWith(`-${suffix}`) ? id : `${id}-${suffix}`);
      }
    }
  }
  return map;
}
const UID_SLOT = '\0';
const toJsExpr = s => (s.includes(UID_SLOT)
  ? '`' + s.split(UID_SLOT).map(p => p.replace(/[\\`$]/g, '\\$&')).join('${uid}') + '`'
  : jsString(s));
function rewriteSvgUrls(value, svgIdMap, useUid = false) {
  if (!svgIdMap || !svgIdMap.size || !String(value).includes('#')) return value;
  const tail = useUid ? `-${UID_SLOT}` : '';
  return String(value).replace(/\burl\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/gi, (full, q, id) => (svgIdMap.has(id) ? `url(${q}#${svgIdMap.get(id)}${tail}${q})` : full));
}
function rewriteSvgSelectorIds(sel, svgIdMap) {
  if (!svgIdMap || !svgIdMap.size || !sel.includes('#')) return sel;
  let out = '', q = null, br = 0;
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (q) { out += ch; if (ch === '\\' && i + 1 < sel.length) { out += sel[++i]; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; out += ch; continue; }
    if (ch === '[') { br++; out += ch; continue; }
    if (ch === ']') { br = Math.max(0, br - 1); out += ch; continue; }
    if (!br && ch === '#') {
      const m = /^#([A-Za-z_-][A-Za-z0-9_-]*)(?=$|[\s>+~.:#,\[)])/.exec(sel.slice(i));
      if (m && svgIdMap.has(m[1])) { out += `#${svgIdMap.get(m[1])}`; i += m[0].length - 1; continue; }
    }
    out += ch;
  }
  return out;
}
// r6 GG1: 중복 선언이나 !important가 있는 인라인 스타일을 감지해 CSS 규칙으로 승격하거나 단독 호출에서는 중복 키를 제거한다
function parseInlineDecls(css, kfMap = null, svgIdMap = null, useUid = false) {
  const decls = [];
  const seen = new Set();
  let needsRule = false;
  for (const decl of splitTop(String(css || ''), ';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const k = decl.slice(0, i).trim();
    const rawV = decl.slice(i + 1).trim();
    if (!k || !rawV) continue;
    const v1 = kfMap ? rewriteAnimationValue(k, rawV, kfMap) : rawV;
    const v = svgIdMap?.size ? rewriteSvgUrls(v1, svgIdMap, useUid) : v1;
    const key = k.startsWith('--') ? k : camel(k.toLowerCase());
    if (seen.has(key) || /!\s*important\b/i.test(v)) needsRule = true;
    seen.add(key);
    decls.push({prop: k, key, value: v, custom: k.startsWith('--')});
  }
  return {decls, needsRule};
}
function styleObject(css, kfMap = null, svgIdMap = null, useUid = false) {
  const {decls} = parseInlineDecls(css, kfMap, svgIdMap, useUid);
  const byKey = new Map();
  for (const d of decls) {
    const imp = /!\s*important\s*$/i.test(d.value);
    const val = imp ? d.value.replace(/\s*!\s*important\s*$/i, '').trim() : d.value;
    if (!val) continue;
    const prev = byKey.get(d.key);
    if (prev && prev.imp && !imp) continue;
    byKey.set(d.key, {...d, value: val, imp});
  }
  const parts = [];
  let hasCustom = false;
  for (const d of byKey.values()) {
    if (d.custom) { hasCustom = true; parts.push(`${jsString(d.key)}: ${toJsExpr(d.value)}`); }
    else parts.push(`${d.key}: ${toJsExpr(d.value)}`);
  }
  // GG9: CSS 사용자 정의 속성(--*)이 들어간 인라인 style은 React.CSSProperties로 단언한다
  return hasCustom ? `{{${parts.join(', ')}} as React.CSSProperties}` : `{{${parts.join(', ')}}}`;
}

// GE16: 결정적 CSS → Tailwind 유틸리티 변환기
const TW_DISPLAY = Object.freeze({flex: 'flex', 'inline-flex': 'inline-flex', grid: 'grid', 'inline-grid': 'inline-grid', block: 'block', 'inline-block': 'inline-block', inline: 'inline', none: 'hidden', contents: 'contents'});
const TW_FLEX_DIR = Object.freeze({row: 'flex-row', 'row-reverse': 'flex-row-reverse', column: 'flex-col', 'column-reverse': 'flex-col-reverse'});
const TW_FLEX_WRAP = Object.freeze({wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse'});
const TW_ALIGN = Object.freeze({center: 'items-center', 'flex-start': 'items-start', start: 'items-start', 'flex-end': 'items-end', end: 'items-end', stretch: 'items-stretch', baseline: 'items-baseline'});
const TW_JUSTIFY = Object.freeze({center: 'justify-center', 'flex-start': 'justify-start', start: 'justify-start', 'flex-end': 'justify-end', end: 'justify-end', 'space-between': 'justify-between', 'space-around': 'justify-around', 'space-evenly': 'justify-evenly'});
const TW_FONT_WEIGHT = Object.freeze({100: 'font-thin', 200: 'font-extralight', 300: 'font-light', 400: 'font-normal', normal: 'font-normal', 500: 'font-medium', 600: 'font-semibold', 700: 'font-bold', bold: 'font-bold', 800: 'font-extrabold', 900: 'font-black'});
const TW_TEXT_ALIGN = Object.freeze({left: 'text-left', center: 'text-center', right: 'text-right', justify: 'text-justify', start: 'text-start', end: 'text-end'});
const TW_POS = new Set(['static', 'fixed', 'absolute', 'relative', 'sticky']);
const TW_OVERFLOW = new Set(['auto', 'hidden', 'clip', 'visible', 'scroll']);
const CSS_LEN = /^(?:0|[+-]?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|vw|vh|vmin|vmax|ch|ex|dvh|svh|lvh))$/i;
const TW_SAFE_ARBITRARY = /^[A-Za-z0-9_#%.,()+-]+$/;
function twArbitrary(raw) {
  const compact = String(raw || '').trim().replace(/\s*,\s*/g, ',').replace(/\s+/g, '_');
  if (!compact || /[;{}\[\]"'\\]/.test(compact) || !TW_SAFE_ARBITRARY.test(compact)) return null;
  return compact;
}
function cssDeclToTailwind(prop, value) {
  const v = String(value || '').trim();
  const low = v.toLowerCase();
  if (!v || /[;{}"'\\]|url\(|gradient\(/i.test(v)) return null;
  if (prop === 'display') return Object.hasOwn(TW_DISPLAY, low) ? TW_DISPLAY[low] : null;
  if (prop === 'flex-direction') return Object.hasOwn(TW_FLEX_DIR, low) ? TW_FLEX_DIR[low] : null;
  if (prop === 'flex-wrap') return Object.hasOwn(TW_FLEX_WRAP, low) ? TW_FLEX_WRAP[low] : null;
  if (prop === 'align-items') return Object.hasOwn(TW_ALIGN, low) ? TW_ALIGN[low] : null;
  if (prop === 'justify-content') return Object.hasOwn(TW_JUSTIFY, low) ? TW_JUSTIFY[low] : null;
  if (prop === 'text-align') return Object.hasOwn(TW_TEXT_ALIGN, low) ? TW_TEXT_ALIGN[low] : null;
  if (prop === 'position') return TW_POS.has(low) ? low : null;
  if (prop === 'overflow') return TW_OVERFLOW.has(low) ? `overflow-${low}` : null;
  if (prop === 'overflow-x') return TW_OVERFLOW.has(low) ? `overflow-x-${low}` : null;
  if (prop === 'overflow-y') return TW_OVERFLOW.has(low) ? `overflow-y-${low}` : null;
  if (prop === 'font-weight') {
    if (Object.hasOwn(TW_FONT_WEIGHT, low)) return TW_FONT_WEIGHT[low];
    return /^\d{3}$/.test(low) ? `font-[${low}]` : null;
  }
  if (prop === 'gap' || prop === 'row-gap' || prop === 'column-gap') {
    const toks = v.split(/\s+/);
    if (toks.length > 2 || !toks.every(t => CSS_LEN.test(t))) return null;
    const prefix = prop === 'row-gap' ? 'gap-y' : prop === 'column-gap' ? 'gap-x' : 'gap';
    const arb = twArbitrary(v);
    return arb ? `${prefix}-[${arb}]` : null;
  }
  const padMap = {padding: 'p', 'padding-top': 'pt', 'padding-right': 'pr', 'padding-bottom': 'pb', 'padding-left': 'pl', 'padding-inline': 'px', 'padding-block': 'py'};
  if (Object.hasOwn(padMap, prop)) {
    const toks = v.split(/\s+/);
    if (toks.length > 4 || !toks.every(t => CSS_LEN.test(t))) return null;
    if (toks.length === 1 && toks[0] === '0') return `${padMap[prop]}-0`;
    const arb = twArbitrary(v);
    return arb ? `${padMap[prop]}-[${arb}]` : null;
  }
  const marMap = {margin: 'm', 'margin-top': 'mt', 'margin-right': 'mr', 'margin-bottom': 'mb', 'margin-left': 'ml', 'margin-inline': 'mx', 'margin-block': 'my'};
  if (Object.hasOwn(marMap, prop)) {
    const toks = v.split(/\s+/);
    if (toks.length > 4 || !toks.every(t => t.toLowerCase() === 'auto' || CSS_LEN.test(t))) return null;
    if (toks.length === 1 && toks[0] === '0') return `${marMap[prop]}-0`;
    if (toks.length === 1 && toks[0].toLowerCase() === 'auto') return `${marMap[prop]}-auto`;
    const arb = twArbitrary(v);
    return arb ? `${marMap[prop]}-[${arb}]` : null;
  }
  if (prop === 'border-radius') {
    if (low === '9999px') return 'rounded-full';
    if (low === '0') return 'rounded-none';
    if (v.includes('/')) return null;
    const toks = v.split(/\s+/);
    if (toks.length > 4 || !toks.every(t => CSS_LEN.test(t))) return null;
    const arb = twArbitrary(v);
    return arb ? `rounded-[${arb}]` : null;
  }
  if (prop === 'font-size') {
    if (!CSS_LEN.test(v)) return null;
    const arb = twArbitrary(v);
    return arb ? `text-[${arb}]` : null;
  }
  if (prop === 'line-height') {
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(v) && !CSS_LEN.test(v)) return null;
    const arb = twArbitrary(v);
    return arb ? `leading-[${arb}]` : null;
  }
  if (prop === 'color') {
    if (!parseCssColor(v)) return null;
    const arb = twArbitrary(v);
    return arb ? `text-[${arb}]` : null;
  }
  if (prop === 'background-color' || prop === 'background') {
    if (!parseCssColor(v)) return null;
    const arb = twArbitrary(v);
    return arb ? `bg-[${arb}]` : null;
  }
  const sizeMap = {width: 'w', 'max-width': 'max-w', 'min-width': 'min-w', height: 'h', 'max-height': 'max-h', 'min-height': 'min-h'};
  if (Object.hasOwn(sizeMap, prop)) {
    const p = sizeMap[prop];
    if (low === '100%' && (p === 'w' || p === 'h')) return `${p}-full`;
    if (low === 'auto' && (p === 'w' || p === 'h')) return `${p}-auto`;
    if (low === 'none' && (p === 'max-w' || p === 'max-h')) return `${p}-none`;
    if (low === 'fit-content') return `${p}-fit`;
    if (low === 'min-content') return `${p}-min`;
    if (low === 'max-content') return `${p}-max`;
    if (!CSS_LEN.test(v)) return null;
    const arb = twArbitrary(v);
    return arb ? `${p}-[${arb}]` : null;
  }
  return null;
}
function declsRaw(body) {
  return splitTop(String(body || ''), ';').map(d => {
    const k = d.indexOf(':');
    if (k < 0) return null;
    // GG8: CSS 사용자 정의 속성(--*)의 대소문자를 보존한다
    const prop = normProp(d.slice(0, k));
    const rawVal = d.slice(k + 1).trim();
    if (!prop || !rawVal) return null;
    const important = /!important\s*$/i.test(rawVal);
    const value = rawVal.replace(/!important\s*$/i, '').trim();
    return value ? {prop, value, rawVal, important} : null;
  }).filter(Boolean);
}
const twConflictKey = prop => (prop === 'background' || prop === 'background-color' ? 'background-color' : prop);
// GG7 · Carbon-F2: padding · margin · overflow · gap · flex-flow · font 줄임 속성과 개별 속성 간 충돌 · 정리를 일관되게 처리한다
const SHORTHAND_LONGHANDS = Object.freeze({
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'padding-inline', 'padding-block'],
  'padding-inline': ['padding-left', 'padding-right'],
  'padding-block': ['padding-top', 'padding-bottom'],
  margin: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'margin-inline', 'margin-block'],
  'margin-inline': ['margin-left', 'margin-right'],
  'margin-block': ['margin-top', 'margin-bottom'],
  overflow: ['overflow-x', 'overflow-y'],
  gap: ['row-gap', 'column-gap'],
  'flex-flow': ['flex-direction', 'flex-wrap'],
  font: ['font-size', 'font-weight', 'line-height', 'font-family', 'font-style', 'font-variant', 'font-stretch'],
});
const clearShorthand = (map, group) => {
  const subs = SHORTHAND_LONGHANDS[group];
  if (subs) { for (const k of subs) map.delete(k); }
  if (group === 'padding' || group === 'margin' || group === 'overflow') {
    for (const k of [...map.keys()]) if (k.startsWith(group + '-')) map.delete(k);
  }
};
const groupsConflict = (a, b) => {
  if (a === b) return true;
  for (const [sh, subs] of Object.entries(SHORTHAND_LONGHANDS)) {
    if ((a === sh && (subs.includes(b) || b.startsWith(sh + '-')))
      || (b === sh && (subs.includes(a) || a.startsWith(sh + '-')))) return true;
  }
  return false;
};
const INTERACTIVE_PSEUDO = /:(?:hover|focus|focus-visible|focus-within|active|checked|disabled|enabled|invalid|valid|target|visited|open)\b/i;
/*
 * GE16 · GG5 · GG7 · Fable r4 설계검토: 최상위 단일 클래스 선택자(.hero, .cta 등)의 공통 CSS 선언을 Tailwind 유틸리티로 옮긴다.
 * @layer components를 쓰지 않아 Tailwind v3 preflight · normalize.css에 기본 스타일이 지지 않게 하고,
 * 대신 레이어 없는 나머지 <style> 규칙(요소 · 복합 선택자 · 앞선 미추출 선언 등)이 건드리는 속성 그룹은 추출하지 않아 특수성 역전을 막는다.
 */
function extractTailwindFromCss(css, usedClasses, bodyClasses = null) {
  const nodes = parseCss(css);
  // 비단일 상단 규칙(비-상호작용 의사 클래스)이 선언하는 속성 그룹은 <style>의 .scope <sel>이 (0,1,1)+ 특수성을 가지므로 Tailwind 추출에서 제외한다.
  // 단, html · body · :root 자신만 가리키는 규칙은 body에 붙은 클래스(bodyClasses)와만 직접 경쟁한다.
  const isRootOnly = p => /^(?:html|body|:root)(?:[.#][A-Za-z0-9_-]+|\[[^\]]*\])*$/i.test(p);
  const keptPropBlocked = new Set();
  const rootPropBlocked = new Set();
  const earliestGroupProp = new Map();
  const earliestRootGroupProp = new Map();
  const laterBlocked = new Map();
  // GF11: 앞선 @media · @supports 그룹에 선언된 속성 그룹은 뒤 규칙과 선언 순서 충돌을 막기 위해 추출에서 제외한다
  const recordGroup = (list, topIdx) => {
    for (const child of list) {
      if (child.type === 'group') { recordGroup(child.children, topIdx); continue; }
      if (child.type !== 'rule') continue;
      const groups = declsRaw(child.body).map(d => twConflictKey(d.prop));
      if (!groups.length) continue;
      for (const p of splitTop(child.selector).map(x => x.trim()).filter(Boolean)) {
        if (INTERACTIVE_PSEUDO.test(p)) continue;
        const map = isRootOnly(p) ? earliestRootGroupProp : earliestGroupProp;
        for (const g of groups) map.set(g, Math.min(map.get(g) ?? Infinity, topIdx));
        if (!isRootOnly(p) && !/[.#\[]/.test(p)) for (const g of groups) keptPropBlocked.add(g);
      }
    }
  };
  for (let idx = 0; idx < nodes.length; idx++) {
    const n = nodes[idx];
    if (n.type === 'group') { recordGroup(n.children, idx); continue; }
    if (n.type !== 'rule') continue;
    const single = /^\.([A-Za-z_-][A-Za-z0-9_-]*)$/.exec(n.selector.trim());
    if (single && usedClasses.has(single[1])) {
      // GF12: 단일 클래스 규칙에 미추출 · !important 선언이 남으면(.scope .cls) 같은 속성 그룹의 다른 클래스 추출을 막아 우선순위 역전을 방지한다
      for (const d of declsRaw(n.body)) {
        if (d.important || !cssDeclToTailwind(d.prop, d.value)) keptPropBlocked.add(twConflictKey(d.prop));
      }
      continue;
    }
    const groups = declsRaw(n.body).map(d => twConflictKey(d.prop));
    if (!groups.length) continue;
    const parts = splitTop(n.selector).map(p => p.trim()).filter(Boolean);
    for (const p of parts) {
      if (INTERACTIVE_PSEUDO.test(p)) continue;
      const targetSet = isRootOnly(p) ? rootPropBlocked : keptPropBlocked;
      for (const g of groups) targetSet.add(g);
    }
    for (const p of parts) {
      if (INTERACTIVE_PSEUDO.test(p)) continue;
      const selClean = p.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[[^\]]*\]/g, '');
      for (const cm of selClean.matchAll(/\.([A-Za-z_-][A-Za-z0-9_-]*)/g)) {
        const cls = cm[1];
        if (!usedClasses.has(cls) || p !== `.${cls}`) continue;
        if (!laterBlocked.has(cls)) laterBlocked.set(cls, new Map());
        const lm = laterBlocked.get(cls);
        for (const g of groups) lm.set(g, Math.max(lm.get(g) ?? -1, idx));
      }
    }
  }
  const isBlocked = (cls, group, idx, keptGroups) => {
    for (const g of keptPropBlocked) if (groupsConflict(g, group)) return true;
    for (const [g, firstIdx] of earliestGroupProp) if (firstIdx < idx && groupsConflict(g, group)) return true;
    if (bodyClasses && bodyClasses.has(cls)) {
      for (const g of rootPropBlocked) if (groupsConflict(g, group)) return true;
      for (const [g, firstIdx] of earliestRootGroupProp) if (firstIdx < idx && groupsConflict(g, group)) return true;
    }
    if (keptGroups && [...keptGroups].some(g => groupsConflict(g, group))) return true;
    const lm = laterBlocked.get(cls);
    if (lm && [...lm.entries()].some(([g, maxIdx]) => maxIdx > idx && groupsConflict(g, group))) return true;
    return false;
  };
  const twByClass = new Map();
  const keptGroupsByClass = new Map();
  const keptNodes = [];
  let order = 0;
  for (let idx = 0; idx < nodes.length; idx++) {
    const n = nodes[idx];
    if (n.type === 'rule') {
      const m = /^\.([A-Za-z_-][A-Za-z0-9_-]*)$/.exec(n.selector.trim());
      if (m && usedClasses.has(m[1])) {
        const cls = m[1];
        const keptDecls = [];
        if (!keptGroupsByClass.has(cls)) keptGroupsByClass.set(cls, new Set());
        const keptGroups = keptGroupsByClass.get(cls);
        for (const d of declsRaw(n.body)) {
          const group = twConflictKey(d.prop);
          const tw = (d.important || isBlocked(cls, group, idx, keptGroups)) ? null : cssDeclToTailwind(d.prop, d.value);
          if (tw) {
            if (!twByClass.has(cls)) twByClass.set(cls, new Map());
            const map = twByClass.get(cls);
            clearShorthand(map, group);
            map.set(group, {tw, order: ++order});
          } else {
            if (twByClass.has(cls)) { clearShorthand(twByClass.get(cls), group); twByClass.get(cls).delete(group); }
            keptGroups.add(group);
            keptDecls.push(`${d.prop}:${d.rawVal}`);
          }
        }
        if (keptDecls.length) keptNodes.push({...n, body: keptDecls.join(';')});
        continue;
      }
    }
    keptNodes.push(n);
  }
  return {twByClass, keptNodes};
}
function expandClassNames(rawClass, twByClass) {
  const base = String(rawClass || '').trim().split(/\s+/).filter(Boolean);
  if (!twByClass || !twByClass.size || !base.length) return base.join(' ');
  const all = [];
  for (const cls of base) {
    const m = twByClass.get(cls);
    if (!m) continue;
    for (const [group, entry] of m) all.push({group, entry});
  }
  // Carbon-F2: 선언 순서(order)대로 적용하면서 나중 줄임 속성이 앞선 개별 속성을 정리하게 한다
  all.sort((a, b) => a.entry.order - b.entry.order);
  const winners = new Map();
  for (const {group, entry} of all) {
    clearShorthand(winners, group);
    winners.set(group, entry);
  }
  const tw = [...winners.values()].map(e => e.tw);
  return [...new Set([...base, ...tw])].join(' ');
}
function toJsx(markup, twByClass = null, kfMap = null, svgIdMap = null, useUid = false, inlineCss = null) {
  let out = '', svgDepth = 0;
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:=(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/g;
  const tail = useUid ? `-${UID_SLOT}` : '';
  for (const m of markup.matchAll(re)) {
    if (m[5] !== undefined) { out += m[5].replace(/[{}]/g, c => `{'${c}'}`); continue; }
    const closing = m[1] === '/', raw = m[2].toLowerCase(), tag = SVG_TAGS[raw] || raw;
    if (closing) { if (raw === 'svg' && svgDepth > 0) svgDepth--; if (!VOID.has(raw)) out += `</${tag}>`; continue; }
    const selfClose = VOID.has(raw) || !!m[4];
    const inSvg = svgDepth > 0 || raw === 'svg';
    if (raw === 'svg' && !selfClose) svgDepth++;
    const attrs = [];
    let classIdx = -1, classStr = null;
    const inlineClasses = [];
    for (const a of m[3].matchAll(/\s+([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:=(?:"([^"]*)"|'([^']*)'))?/g)) {
      const name = a[1].toLowerCase(), rawVal = a[2] ?? a[3], value = rawVal === undefined ? null : decodeHtmlEntities(rawVal);
      if (name === 'style') {
        if (!value) continue;
        if (inlineCss) {
          const parsed = parseInlineDecls(value, kfMap, svgIdMap, false);
          if (parsed.needsRule && parsed.decls.length) {
            const cls = `si-${inlineCss.hash}-${inlineCss.rules.length}`;
            inlineClasses.push(cls);
            inlineCss.rules.push(`${inlineCss.scope} .${cls}{${parsed.decls.map(d => `${d.prop}:${d.value}`).join(';')}}`);
            continue;
          }
        }
        attrs.push(`style=${styleObject(value, kfMap, svgIdMap, useUid)}`);
        continue;
      }
      if (/^on/.test(name)) continue;
      const key = ATTR_MAP[name] || (name.startsWith('aria-') || name.startsWith('data-') ? name : camel(name));
      if (key === 'className' && typeof value === 'string') {
        classStr = expandClassNames(value, twByClass);
        classIdx = attrs.length;
        attrs.push(`className={${jsString(classStr)}}`);
        continue;
      }
      // GF15 · r5 GA44: SVG 내부 id 정의와 url(#...) · href/#... 참조를 컴포넌트 + 인스턴스(useId) 고유 접미사로 격리한다
      let outVal = value;
      if (svgIdMap?.size && typeof outVal === 'string') {
        if (name === 'id' && inSvg && svgIdMap.has(outVal.trim())) outVal = svgIdMap.get(outVal.trim()) + tail;
        else if ((name === 'href' || name === 'xlink:href') && outVal.startsWith('#') && svgIdMap.has(outVal.slice(1))) outVal = '#' + svgIdMap.get(outVal.slice(1)) + tail;
        else if (outVal.includes('url(')) outVal = rewriteSvgUrls(outVal, svgIdMap, useUid);
      }
      // GD13 · GE8 · Carbon-F4: 불리언 · 숫자 속성은 알맞은 JSX 표현식으로, 문자열 속성은 엔티티 복원된 JSX 리터럴로 내보낸다
      if (outVal === null || (BOOL_JSX_ATTRS.has(name) && (outVal === '' || outVal.toLowerCase() === name))) {
        attrs.push(key);
      } else if (NUMERIC_JSX_ATTRS.has(key) && /^-?\d+$/.test(outVal.trim())) {
        attrs.push(`${key}={${Number(outVal.trim())}}`);
      } else {
        attrs.push(`${key}={${toJsExpr(outVal)}}`);
      }
    }
    if (inlineClasses.length) {
      const merged = [classStr, ...inlineClasses].filter(Boolean).join(' ');
      if (classIdx >= 0) attrs[classIdx] = `className={${jsString(merged)}}`;
      else attrs.push(`className={${jsString(merged)}}`);
    }
    out += `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}${selfClose ? ' />' : '>'}`;
  }
  return out;
}
/*
 * GD14 · GG6 · GG10: 모든 일반 선택자 앞에 범위 뿌리(.solio-design-root-xxxxxxxx 등)를 붙인다. html · body · :root는 뿌리 자신으로 바꾼다.
 * body에 붙은 클래스 · id(.theme, #landing)를 겨냥한 선택자도 래퍼 자신에 바로 붙인다.
 * @media · @supports 같은 묶음 안쪽도 같은 규칙을 따르고, @keyframes 이름과 animation 참조는 시안 고유 접미사로 격리한다.
 */
function scopeSelector(sel, scope, {bodyClasses = null, bodyId = ''} = {}) {
  const t = sel.trim();
  if (!t) return t;
  const ROOT = /^(?:html|body|:root)(?=$|[\s>+~.:#\[])/i;
  let rest = t, hadRoot = false, joiner = ' ';
  for (let k = 0; k < 4; k++) {
    const m = ROOT.exec(rest);
    if (!m) break;
    hadRoot = true;
    rest = rest.slice(m[0].length);
    if (/^[.:#[]/.test(rest)) { joiner = ''; break; }
    const lead = /^\s*([>+~])?\s*/.exec(rest);
    rest = rest.slice(lead[0].length);
    joiner = lead[1] ? ` ${lead[1]} ` : ' ';
    if (!rest) break;
  }
  if (!hadRoot) {
    const firstClass = /^\.([A-Za-z_-][A-Za-z0-9_-]*)(?=$|[\s>+~.:#\[])/.exec(t);
    if (firstClass && bodyClasses && bodyClasses.has(firstClass[1])) return `${scope}${t}`;
    const firstId = /^#([A-Za-z_-][A-Za-z0-9_-]*)(?=$|[\s>+~.:#\[])/.exec(t);
    if (firstId && bodyId && firstId[1] === bodyId) return `${scope}${t}`;
    return `${scope} ${t}`;
  }
  return rest ? `${scope}${joiner}${rest}` : scope;
}
function parseKeyframePrelude(prelude) {
  const m = /^@((?:-[a-z]+-)?keyframes)\s+(?:"([^"]+)"|'([^']+)'|([A-Za-z_-][A-Za-z0-9_-]*))\s*$/i.exec(String(prelude || '').trim());
  if (!m) return null;
  const name = m[2] ?? m[3] ?? m[4];
  return {at: m[1], name, quoted: m[2] !== undefined ? '"' : m[3] !== undefined ? "'" : ''};
}
function collectKeyframes(nodes, suffix) {
  const kfMap = new Map();
  if (!suffix) return kfMap;
  const walk = list => {
    for (const n of list) {
      if (n.type === 'group') { walk(n.children); continue; }
      if (n.type === 'at') {
        const kf = parseKeyframePrelude(n.prelude);
        if (kf && !kfMap.has(kf.name)) kfMap.set(kf.name, kf.name.endsWith(`-${suffix}`) ? kf.name : `${kf.name}-${suffix}`);
      }
    }
  };
  walk(nodes);
  return kfMap;
}
const ANIM_KW = new Set(['none', 'infinite', 'normal', 'reverse', 'alternate', 'alternate-reverse', 'forwards', 'backwards', 'both', 'running', 'paused', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'step-start', 'step-end', 'inherit', 'initial', 'unset', 'revert']);
function rewriteAnimationValue(prop, value, kfMap) {
  if (!kfMap || !kfMap.size) return value;
  const low = String(prop || '').trim().toLowerCase();
  if (!/^(?:-webkit-)?animation(?:-name)?$/.test(low)) return value;
  const isNameOnly = low.endsWith('-name');
  return splitTop(String(value || ''), ',').map(part => {
    if (isNameOnly) {
      const m = /^(\s*)(?:"([^"]+)"|'([^']+)'|([A-Za-z_-][A-Za-z0-9_-]*))(\s*(?:!important)?\s*)$/i.exec(part);
      if (!m) return part;
      const name = m[2] ?? m[3] ?? m[4];
      if (!kfMap.has(name)) return part;
      const q = m[2] !== undefined ? '"' : m[3] !== undefined ? "'" : '';
      return `${m[1]}${q}${kfMap.get(name)}${q}${m[5]}`;
    }
    return part.replace(/"([^"]+)"|'([^']+)'|([A-Za-z_-][A-Za-z0-9_-]*\([^)]*\))|([+-]?(?:\d+\.?\d*|\.\d+)[A-Za-z%]*)|([A-Za-z_-][A-Za-z0-9_-]*)/g, (tok, dq, sq, fn, num, ident) => {
      if (fn || num) return tok;
      if (dq !== undefined) return kfMap.has(dq) ? `"${kfMap.get(dq)}"` : tok;
      if (sq !== undefined) return kfMap.has(sq) ? `'${kfMap.get(sq)}'` : tok;
      if (ident && !ANIM_KW.has(ident.toLowerCase()) && kfMap.has(ident)) return kfMap.get(ident);
      return tok;
    });
  }).join(',');
}
function rewriteRuleBodyKeyframes(body, kfMap) {
  if (!kfMap || !kfMap.size || !/animation/i.test(body)) return body;
  return splitTop(String(body || ''), ';').map(d => {
    const k = d.indexOf(':');
    if (k < 0) return d;
    const rawProp = d.slice(0, k);
    const prop = rawProp.trim().toLowerCase();
    if (!/^(?:-webkit-)?animation(?:-name)?$/.test(prop)) return d;
    return `${rawProp}:${rewriteAnimationValue(prop, d.slice(k + 1), kfMap)}`;
  }).join(';');
}
function renderScopedNodes(nodes, scope, opts = {}) {
  const {bodyClasses = null, bodyId = '', kfMap = null, svgIdMap = null} = opts;
  const renderOne = n => {
    if (n.type === 'statement') return /^@(?:import|charset|namespace)\b/i.test(n.text) ? '' : `${n.text};`;
    if (n.type === 'group') return `${n.prelude}{${renderScopedNodes(n.children, scope, opts)}}`;
    if (n.type === 'at') {
      const kf = kfMap?.size ? parseKeyframePrelude(n.prelude) : null;
      const prelude = kf && kfMap.has(kf.name) ? `@${kf.at} ${kf.quoted}${kfMap.get(kf.name)}${kf.quoted}` : n.prelude;
      return `${prelude}{${n.body}}`;
    }
    const rawSel = splitTop(n.selector).map(x => scopeSelector(x, scope, {bodyClasses, bodyId})).filter(Boolean).join(',');
    const sel = svgIdMap?.size ? rewriteSvgSelectorIds(rawSel, svgIdMap) : rawSel;
    const body = rewriteRuleBodyKeyframes(n.body, kfMap);
    return `${sel}{${svgIdMap?.size ? rewriteSvgUrls(body, svgIdMap) : body}}`;
  };
  return nodes.map(renderOne).join('');
}
function scopeCss(css, scope, opts = {}) {
  const nodes = parseCss(css);
  const kfMap = opts.keyframeSuffix ? collectKeyframes(nodes, opts.keyframeSuffix) : null;
  return renderScopedNodes(nodes, scope, {...opts, kfMap});
}
function parseTagAttrs(attrText) {
  const out = {};
  for (const m of String(attrText || '').matchAll(/\s+([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const k = m[1].toLowerCase();
    if (!Object.hasOwn(out, k)) out[k] = decodeAttr(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}
function convertHtmlToReactTsx(html, componentName = 'SolioDesign', opts = {}) {
  const rawHtml = String(html || '');
  const name = /^[A-Z][A-Za-z0-9]{0,63}$/.test(componentName) ? componentName : 'SolioDesign';
  const safe = H.sanitizeHomepageHtml(rawHtml, {allowEmbeddedImages: true}) || '';
  const css = [...safe.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n');
  const bodyMatch = /<body([^>]*)>([\s\S]*)<\/body>/i.exec(safe);
  const bodyAttrs = parseTagAttrs(bodyMatch?.[1] || '');
  const rawBodyAttrs = parseTagAttrs(/<body([^>]*)>/i.exec(rawHtml)?.[1] || '');
  const rawHtmlAttrs = parseTagAttrs(/<html([^>]*)>/i.exec(rawHtml)?.[1] || '');
  const body = bodyMatch?.[2]?.trim() || '';
  const bodyClass = bodyAttrs.class || '';
  const bodyId = bodyAttrs.id || '';
  const bodyStyle = bodyAttrs.style || '';
  // GE9 · GF14: body의 id · style · className · dir · lang을 보존하고, body에 없으면 원문 html의 dir · lang을 검증해 상속한다
  const validDir = v => (/^(?:ltr|rtl|auto)$/i.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : '');
  const validLang = v => (/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(String(v || '').trim()) ? String(v).trim() : '');
  const bodyDir = validDir(bodyAttrs.dir) || validDir(rawBodyAttrs.dir) || validDir(rawHtmlAttrs.dir);
  const bodyLang = validLang(bodyAttrs.lang) || validLang(rawBodyAttrs.lang) || validLang(rawHtmlAttrs.lang);
  // GE10: 시안 내용(또는 revisionId) 해시를 붙여 기본 이름으로 내보낸 두 컴포넌트를 함께 마운트해도 스타일이 섞이지 않는다
  const baseScope = name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() + '-root';
  const scopeHash = C.sha256Hex((typeof opts?.revisionId === 'string' && opts.revisionId ? opts.revisionId + '\n' : '') + (safe || rawHtml)).slice(0, 8);
  const scope = `.${baseScope}-${scopeHash}`;
  // GE16 · GG5 · GG6 · GG10 · GF11 · GF12 · GF13 · GF15: 충돌 없는 단순 클래스만 Tailwind로 옮기고, SVG ID · 키프레임을 고유 해시로 격리하며 <style>을 래퍼 형제로 둔다
  const bodyClasses = new Set(bodyClass.split(/\s+/).filter(Boolean));
  const usedClasses = new Set(bodyClasses);
  for (const m of body.matchAll(/\sclass="([^"]*)"/g)) {
    for (const c of decodeAttr(m[1]).split(/\s+/).filter(Boolean)) usedClasses.add(c);
  }
  const {twByClass, keptNodes} = extractTailwindFromCss(css, usedClasses, bodyClasses);
  const kfMap = collectKeyframes(keptNodes, scopeHash);
  const svgIdMap = collectSvgIds(body, scopeHash);
  const hasSvgIds = svgIdMap.size > 0;
  const baseScoped = renderScopedNodes(keptNodes, scope, {bodyClasses, bodyId, kfMap, svgIdMap});
  const inlineCss = {scope, hash: scopeHash, rules: []};
  let bodyInlineCls = '', bodyStyleAttr = '';
  if (bodyStyle) {
    const bp = parseInlineDecls(bodyStyle, kfMap, svgIdMap, false);
    if (bp.needsRule && bp.decls.length) {
      bodyInlineCls = `si-${scopeHash}-${inlineCss.rules.length}`;
      inlineCss.rules.push(`${scope}.${bodyInlineCls}{${bp.decls.map(d => `${d.prop}:${d.value}`).join(';')}}`);
    } else {
      bodyStyleAttr = `style=${styleObject(bodyStyle, kfMap, svgIdMap, hasSvgIds)}`;
    }
  }
  const bodyJsx = toJsx(body, twByClass, kfMap, svgIdMap, hasSvgIds, inlineCss);
  const scoped = baseScoped + inlineCss.rules.join('');
  const rootClass = [scope.slice(1), expandClassNames(bodyClass, twByClass), bodyInlineCls].filter(Boolean).join(' ');
  const rootAttrs = [
    ...(bodyId ? [`id={${jsString(bodyId)}}`] : []),
    `className={${jsString(rootClass)}}`,
    ...(bodyStyleAttr ? [bodyStyleAttr] : []),
    ...(bodyDir ? [`dir={${jsString(bodyDir)}}`] : []),
    ...(bodyLang ? [`lang={${jsString(bodyLang)}}`] : []),
  ];
  const cssNeedsUid = hasSvgIds && [...svgIdMap.values()].some(v => scoped.includes(`#${v}`));
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const cssIdPat = cssNeedsUid ? [...svgIdMap.values()].map(escRe).join('|') : '';
  // GG4 · GF13 · r5 GA13 · GA44: SVG ID가 있으면 useId()로 인스턴스별 ID · CSS #id/url() 참조를 격리한다
  return [
    `import type React from 'react';`,
    ...(hasSvgIds ? [`import { useId } from 'react';`] : []),
    '',
    `// 솔리오 디자인실에서 내보낸 React + Tailwind 컴포넌트입니다. 외부 주소를 부르지 않는 범위 지정 스타일을 함께 씁니다.`,
    `const css = ${jsString(scoped)};`, '',
    `export default function ${name}(): React.ReactElement {`,
    ...(hasSvgIds ? [`  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');`] : []),
    ...(cssNeedsUid ? [`  const scopedCss = css.replace(/#(?:${cssIdPat})(?![A-Za-z0-9_-])/g, \`$&-\${uid}\`);`] : []),
    '  return (', '    <>',
    `      <style>{${cssNeedsUid ? 'scopedCss' : 'css'}}</style>`, `      <div ${rootAttrs.join(' ')}>`,
    `        ${bodyJsx}`, '      </div>', '    </>', '  );', '}', ''].join('\n');
}

// ───────────── 그림 슬롯 ─────────────

function slotsFrom(raw) {
  const out = [];
  for (const s of Array.isArray(raw) ? raw : []) {
    const id = typeof s?.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(s.id) ? s.id : null;
    if (!id || out.some(x => x.id === id)) continue;
    out.push({id, prompt: C.clean(s.prompt, 900), alt: C.clean(s.alt, 120), aspect: ['landscape', 'portrait', 'square'].includes(s.aspect) ? s.aspect : 'landscape'});
    if (out.length >= 3) break;
  }
  return out;
}
/* 템플릿에 실제로 남은 [[SLOT:id]] 자리(나온 순서, 겹침 포함) */
const slotIdsIn = template => [...String(template || '').matchAll(SLOT_MARK)].map(m => m[1]);
function insertSlots(template, markupById, palette, slotMeta = {}) {
  const {fallbackSvg} = require('./solio-design-images.cjs');
  return String(template).replace(SLOT_MARK, (_, id) => {
    if (markupById[id]) return markupById[id];
    const m = slotMeta?.[id];
    return fallbackSvg({id, ...(m?.alt ? {alt: m.alt} : {}), ...(m?.aspect ? {aspect: m.aspect} : {})}, palette || {});
  });
}
/* 템플릿과 슬롯으로 최종 판을 짓고, 그림 예산을 넘으면 그림을 SVG로 바꿔 다시 짓는다 */
function assemble(template, slotMarkup, palette, slotMeta = {}) {
  let html = H.sanitizeHomepageHtml(insertSlots(template, slotMarkup, palette, slotMeta), DESIGN_OPTS);
  if (html && H.fitsDesignHtml(html)) return {html, droppedImages: false};
  const {fallbackSvg} = require('./solio-design-images.cjs');
  const svgOnly = Object.fromEntries(Object.keys(slotMarkup).map(id => {
    const m = slotMeta?.[id];
    return [id, fallbackSvg({id, ...(m?.alt ? {alt: m.alt} : {}), ...(m?.aspect ? {aspect: m.aspect} : {})}, palette || {})];
  }));
  html = H.sanitizeHomepageHtml(insertSlots(template, svgOnly, palette, slotMeta), DESIGN_OPTS);
  return html && H.fitsDesignHtml(html) ? {html, droppedImages: true} : {html: '', droppedImages: true};
}
const SLOT_IMG = /<img\b[^>]*\bclass="solio-slot-img"[^>]*>/gi;
const SLOT_SVG = /<svg\b[^>]*\bclass="solio-slot-svg"[^>]*>(?:(?!<\/?svg\b)[\s\S])*?<\/svg>/gi;
/*
 * GD7 · GE11: 판 JSON의 slots에는 메타({kind, alt, aspect, mime, bytes})만 두고, 그림 · SVG 바이트는 html 한 곳에만 둔다.
 * 다시 쓸 때는 템플릿의 슬롯 순서와 html의 슬롯 이미지 · SVG 순서를 맞춰 기존 마크업을 모두 되찾는다.
 */
function slotMetaOf(slotsById) {
  const out = {};
  for (const [id, v] of Object.entries(C.plainObject(slotsById) ? slotsById : {})) {
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(id)) continue;
    if (typeof v === 'string') { out[id] = {kind: /class="solio-slot-img"/.test(v) ? 'image' : 'svg'}; continue; }
    if (!C.plainObject(v)) continue;
    out[id] = {
      kind: v.kind === 'image' ? 'image' : 'svg',
      ...(v.alt ? {alt: C.clean(v.alt, 120)} : {}),
      ...(['landscape', 'portrait', 'square'].includes(v.aspect) ? {aspect: v.aspect} : {}),
      ...(typeof v.mime === 'string' ? {mime: v.mime} : {}),
      ...(Number.isSafeInteger(v.bytes) ? {bytes: v.bytes} : {}),
    };
  }
  return out;
}
function recoverSlotMarkup(rev) {
  const slots = C.plainObject(rev?.slots) ? rev.slots : {};
  // 예전 판(slots에 마크업 문자열을 둔 판)은 이미지 · SVG 모두 그대로 읽는다
  const legacy = Object.entries(slots).filter(([, v]) => typeof v === 'string');
  if (legacy.length) return Object.fromEntries(legacy.filter(([, v]) => /class="solio-slot-(?:img|svg)"/.test(v)));
  const meta = slotMetaOf(slots);
  const dropped = rev?.images?.dropped === true;
  const html = String(rev?.html || '');
  const imgs = dropped ? [] : [...html.matchAll(SLOT_IMG)].map(m => m[0]);
  const svgs = [...html.matchAll(SLOT_SVG)].map(m => m[0]);
  const out = {};
  let imgIdx = 0, svgIdx = 0;
  for (const id of slotIdsIn(rev?.template)) {
    const isImg = !dropped && meta[id]?.kind === 'image';
    const tag = isImg ? imgs[imgIdx++] : svgs[svgIdx++];
    if (!tag) continue;
    if (!out[id]) out[id] = tag;
  }
  return out;
}
const IMAGE_FALLBACK_REASONS = new Set(['no_key', 'budget', 'timeout', 'error', 'partial', 'disabled']);
/* GD5 · GD17: 최종 템플릿에 실제로 들어간 슬롯 기준으로 이미지 메타를 다시 센다 */
function imagesMetaFor(template, slotMeta, {dropped = false, base = null} = {}) {
  const ids = [...new Set(slotIdsIn(template))];
  const generated = dropped ? 0 : ids.filter(id => slotMeta[id]?.kind === 'image').length;
  const fallback = ids.length - generated;
  const requested = !!base?.requested;
  let reason = 'none', message = '';
  if (fallback > 0 && requested) {
    const prev = IMAGE_FALLBACK_REASONS.has(base?.reason) ? base.reason : 'error';
    reason = generated > 0 ? 'partial' : prev === 'partial' ? 'error' : prev;
    const {REASON_TEXT} = require('./solio-design-images.cjs');
    message = (base?.reason === reason && typeof base?.message === 'string' && base.message) ? base.message : (REASON_TEXT[reason] || '');
  }
  return {requested, generated, fallback, reason, message,
    ...(base?.provider ? {provider: base.provider} : {}),
    ...(Number.isSafeInteger(base?.chargedMicros) ? {chargedMicros: base.chargedMicros} : {}),
    ...(base?.settlementPending ? {settlementPending: true} : {}),
    ...(base?.meterOverrun ? {meterOverrun: true} : {}),
    ...(base?.estimatedAtCeiling ? {estimatedAtCeiling: true} : {}),
    ...(typeof base?.requestId === 'string' && base.requestId ? {requestId: base.requestId} : {}),
    ...(Array.isArray(base?.pendingRequestIds) && base.pendingRequestIds.length ? {pendingRequestIds: [...base.pendingRequestIds]} : {}),
    ...(Array.isArray(base?.slotBilling) && base.slotBilling.length ? {slotBilling: base.slotBilling.map(x => ({...x}))} : {}),
    ...(dropped ? {dropped: true} : {})};
}

// ───────────── 저장소 ─────────────

const bytesOf = v => Buffer.byteLength(JSON.stringify(v, null, 2) + '\n', 'utf8');
/* GG2 · GF3 · r5 GA41: list.json 요약(초안별 revisions 및 레거시 v1 entry.revisions + draftByRev)으로 runs/<id>.json 이력을 복원한다 */
function reconcileRun(run, entry, draftByRev = null) {
  if (!C.plainObject(run) || !C.plainObject(entry) || !Array.isArray(run.drafts)) return run;
  const listDrafts = new Map((entry.drafts || []).filter(d => C.plainObject(d) && (d.draftId || d.id)).map(d => [d.draftId || d.id, d]));
  const entryList = Array.isArray(entry.revisions) ? entry.revisions.filter(id => typeof id === 'string' && ID.test(id)) : [];
  const entryRevs = new Set(entryList);
  const singleDraft = run.drafts.length === 1;
  const drafts = run.drafts.map(d => {
    if (!C.plainObject(d)) return d;
    const draftId = (typeof d.draftId === 'string' && d.draftId) ? d.draftId : (typeof d.id === 'string' && d.id ? d.id : null);
    const ld = draftId ? listDrafts.get(draftId) : null;
    if (!ld) return draftId && !d.draftId ? {...d, draftId} : d;
    const curRevs = Array.isArray(d.revisions) ? d.revisions : [];
    const curSet = new Set(curRevs);
    let src;
    if (Array.isArray(ld.revisions) && ld.revisions.length) src = ld.revisions;
    else if (singleDraft && entryList.length) src = entryList;
    else if (entryList.length) src = entryList.filter(id => curSet.has(id) || id === ld.head || draftByRev?.get(id) === draftId);
    else src = curRevs;
    const revs = [];
    for (const id of src) {
      if (typeof id === 'string' && (!entryRevs.size || entryRevs.has(id) || id === ld.head) && !revs.includes(id)) revs.push(id);
    }
    if (ld.head && !revs.includes(ld.head)) revs.push(ld.head);
    return {
      ...d,
      ...(draftId ? {draftId} : {}),
      head: ld.head || d.head,
      title: ld.title ?? d.title,
      slopScore: ld.slopScore ?? d.slopScore,
      revisions: revs,
    };
  });
  return {...run, drafts};
}
function createStudioStore({root, now = Date.now, maxBytes = MAX_STUDIO_BYTES, writeJson = C.writeJson}) {
  const dirOf = who => path.join(C.memberRoot(root, who.subjectHash), 'studio');
  const lockOf = who => path.join(dirOf(who), '.studio.lock');
  const emptyList = () => ({v: 1, runs: [], active: null, preferences: null});
  const MISSING = Symbol('MISSING');
  const cleanupErrors = [];
  /* GG1: list.json만 빠진 상태에서 runs · revisions에 기존 .json 이력이 있으면 빈 목록으로 치지 않고 CORRUPT를 던져 sweepOrphans 삭제를 막는다 */
  async function hasExistingStudioData(who) {
    const dir = dirOf(who);
    for (const sub of ['runs', 'revisions']) {
      const subDir = path.join(dir, sub);
      let st;
      try { st = await fs.lstat(subDir); }
      catch (e) { if (e?.code === 'ENOENT') continue; throw fail('CORRUPT'); }
      if (st.isSymbolicLink()) throw fail('SYMLINK_FORBIDDEN');
      if (!st.isDirectory()) throw fail('CORRUPT');
      let names;
      try { names = await fs.readdir(subDir); }
      catch (e) { if (e?.code === 'ENOENT') continue; throw fail('CORRUPT'); }
      if (names.some(n => n.endsWith('.json'))) return true;
    }
    return false;
  }
  /* GE3 · GG1 · GF1 · GF4 · r5 GA40 · r7 GH1 · GH5 · GA6: list.json 자체의 스키마(묶음 항목 · active · preferences)를 검증한다. 전수 읽기와 단건 조회가 같은 규칙을 쓴다 */
  async function readListBase(who) {
    const file = path.join(dirOf(who), 'list.json');
    let v;
    try {
      v = await C.readJsonSafe(file, MISSING, {strict: true});
    } catch (e) {
      if (e?.code === 'SYMLINK_FORBIDDEN') throw e;
      throw fail('CORRUPT');
    }
    if (v === MISSING) {
      if (await hasExistingStudioData(who)) throw fail('CORRUPT');
      return {file, v: null, list: emptyList()};
    }
    if (!C.plainObject(v) || v.v !== 1 || !Array.isArray(v.runs) || v.runs.length > MAX_RUNS * 2) throw fail('CORRUPT');
    const seenRuns = new Set();
    const seenRevs = new Set();
    const runs = [];
    for (const r of v.runs) {
      if (!C.plainObject(r) || typeof r.id !== 'string' || !ID.test(r.id) || seenRuns.has(r.id)) throw fail('CORRUPT');
      seenRuns.add(r.id);
      if (!Array.isArray(r.revisions) || !r.revisions.every(id => typeof id === 'string' && ID.test(id))) throw fail('CORRUPT');
      const revSet = new Set(r.revisions);
      // GA3: 같은 판 ID가 두 묶음에 중복 등록된 손상 목록을 단건 조회 · 전수 조회 모두에서 차단한다
      for (const rid of revSet) {
        if (seenRevs.has(rid)) throw fail('CORRUPT');
        seenRevs.add(rid);
      }
      if (!Array.isArray(r.drafts) || !r.drafts.every(d => C.plainObject(d)
        && ((typeof d.draftId === 'string' && !!d.draftId) || (typeof d.id === 'string' && !!d.id))
        && typeof d.head === 'string' && ID.test(d.head) && revSet.has(d.head)
        && (d.revisions === undefined || (Array.isArray(d.revisions) && d.revisions.every(id => typeof id === 'string' && ID.test(id) && revSet.has(id)))))) throw fail('CORRUPT');
      // r6 GH8: 레거시 id 필드로 저장된 초안 항목도 draftId로 정규화해 모든 소비자에게 동일하게 반환한다
      runs.push({
        ...r,
        drafts: r.drafts.map(d => (typeof d.draftId === 'string' && d.draftId ? {...d} : {...d, draftId: d.id})),
      });
    }
    if (v.active !== null && v.active !== undefined) {
      if (!C.plainObject(v.active)
        || (v.active.runId !== undefined && (typeof v.active.runId !== 'string' || !ID.test(v.active.runId)))
        || (v.active.revisionId !== undefined && (typeof v.active.revisionId !== 'string' || !ID.test(v.active.revisionId)))) throw fail('CORRUPT');
      if (v.active.runId !== undefined) {
        const ar = runs.find(r => r.id === v.active.runId);
        if (!ar || (v.active.revisionId !== undefined && !ar.revisions.includes(v.active.revisionId))) throw fail('CORRUPT');
      }
    }
    if (v.preferences !== null && v.preferences !== undefined && !C.plainObject(v.preferences)) throw fail('CORRUPT');
    return {file, v, list: {v: 1, runs, active: C.plainObject(v.active) ? v.active : null, preferences: C.plainObject(v.preferences) ? v.preferences : null}};
  }
  const RETRY = Symbol('RETRY');
  /* r6 GH1 · r7 GH1 · GH5: 묶음 파일 내부 id 일치와 부모 참조를 목록과 대조하고, 동시 쓰기와 겹친 경우 RETRY를 돌려 한 번만 최신 목록으로 재검증하게 한다 */
  async function verifyRunDisk(who, base, r, retried) {
    const revSet = new Set(r.revisions);
    let diskRun;
    try {
      diskRun = await C.readJsonSafe(fileOf(who, 'runs', r.id), MISSING, {strict: true});
    } catch (e) {
      if (e?.code === 'SYMLINK_FORBIDDEN') throw e;
      throw fail('CORRUPT');
    }
    const retryIfListChanged = async () => {
      if (retried) return false;
      const fresh = await C.readJsonSafe(base.file, MISSING, {strict: true}).catch(() => MISSING);
      return fresh !== MISSING && JSON.stringify(fresh) !== JSON.stringify(base.v);
    };
    if (diskRun === MISSING) {
      if (await retryIfListChanged()) return RETRY;
      throw fail('CORRUPT');
    }
    if (!C.plainObject(diskRun) || diskRun.id !== r.id) throw fail('CORRUPT');
    const runRefs = [
      ...(Array.isArray(diskRun.revisions) ? diskRun.revisions : []),
      ...(Array.isArray(diskRun.drafts) ? diskRun.drafts.flatMap(d => (C.plainObject(d) ? [d.head, ...(Array.isArray(d.revisions) ? d.revisions : [])] : [])) : []),
    ].filter(x => typeof x === 'string' && x);
    if (runRefs.some(rid => !revSet.has(rid))) {
      if (await retryIfListChanged()) return RETRY;
      throw fail('CORRUPT');
    }
    return revSet;
  }
  /* 판 파일 하나를 엄격 모드로 읽어 id · parent · runId를 목록의 묶음과 대조한다. 없으면 MISSING */
  async function readRevisionChecked(who, runId, revSet, rid) {
    let diskRev;
    try {
      diskRev = await C.readJsonSafe(fileOf(who, 'revisions', rid), MISSING, {strict: true});
    } catch (e) {
      if (e?.code === 'SYMLINK_FORBIDDEN') throw e;
      throw fail('CORRUPT');
    }
    if (diskRev === MISSING) return MISSING;
    if (!C.plainObject(diskRev) || diskRev.id !== rid) throw fail('CORRUPT');
    // GA4: parent · runId가 null/undefined가 아닌데 문자열이 아니거나 묶음 범위를 벗어나면 손상으로 차단한다
    if (diskRev.parent !== undefined && diskRev.parent !== null && (typeof diskRev.parent !== 'string' || (diskRev.parent && !revSet.has(diskRev.parent)))) throw fail('CORRUPT');
    if (diskRev.runId !== undefined && diskRev.runId !== null && (typeof diskRev.runId !== 'string' || (diskRev.runId && diskRev.runId !== runId))) throw fail('CORRUPT');
    return diskRev;
  }
  /* 전수 검증: 모든 묶음의 runs/<id>.json과 모든 판 파일을 확인한다(list · transaction · readRun이 쓴다) */
  async function readList(who, {retried = false} = {}) {
    const base = await readListBase(who);
    if (!base.v) return base.list;
    for (const r of base.v.runs) {
      const revSet = await verifyRunDisk(who, base, r, retried);
      if (revSet === RETRY) return readList(who, {retried: true});
      for (const rid of r.revisions) await readRevisionChecked(who, r.id, revSet, rid);
    }
    return base.list;
  }
  /* GA6: 단건 조회용. list.json과 targetId를 가진 묶음 하나의 runs/<id>.json만 검증해 그 묶음 항목을 돌려준다 */
  async function readScopedRunForRevision(who, targetId, {retried = false} = {}) {
    if (!ID.test(String(targetId))) return null;
    const base = await readListBase(who);
    if (!base.v) return null;
    const idx = base.v.runs.findIndex(r => r.revisions.includes(targetId));
    if (idx < 0) return null;
    const revSet = await verifyRunDisk(who, base, base.v.runs[idx], retried);
    if (revSet === RETRY) return readScopedRunForRevision(who, targetId, {retried: true});
    return base.list.runs[idx];
  }
  /* GA6: 검증된 묶음 항목 기준으로 판 파일 하나를 정확히 한 번 엄격 검증해 읽는다. 없으면 null */
  async function readRevisionStrict(who, run, id) {
    if (!ID.test(String(id)) || !run || !Array.isArray(run.revisions)) return null;
    const rev = await readRevisionChecked(who, run.id, new Set(run.revisions), id);
    return rev === MISSING ? null : rev;
  }
  const fileOf = (who, sub, id) => path.join(dirOf(who), sub, id + '.json');
  async function readRun(who, id, knownList = null) {
    if (!ID.test(String(id))) return null;
    const run = await C.readJsonSafe(fileOf(who, 'runs', id), null);
    if (!run) return null;
    if (run.id !== id) throw fail('CORRUPT');
    // r6 GH7: 목록 읽기 오류를 삼키지 않고 전파하며, 현재 목록에 없는 묶음은 유효한 것으로 반환하지 않는다
    const list = knownList || await readList(who);
    const entry = list?.runs?.find(r => r.id === id);
    if (!entry) return null;
    // r5 GA41 · GA1: 다중 초안 목록에 ld.revisions가 없거나 빈 배열일 때, 누락된 중간 판의 draftId를 판 파일에서 복원한다
    let draftByRev = null;
    if (Array.isArray(run.drafts) && run.drafts.length > 1 && Array.isArray(entry.revisions)
      && (entry.drafts || []).some(ld => C.plainObject(ld) && (!Array.isArray(ld.revisions) || ld.revisions.length === 0))) {
      const known = new Set([
        ...run.drafts.flatMap(d => (Array.isArray(d?.revisions) ? d.revisions : [])),
        ...(entry.drafts || []).map(ld => ld?.head).filter(Boolean),
      ]);
      const missing = entry.revisions.filter(rid => ID.test(String(rid)) && !known.has(rid));
      if (missing.length) {
        draftByRev = new Map();
        for (const rid of missing) {
          const rev = await readRevision(who, rid);
          if (rev && rev.runId === id && typeof rev.draftId === 'string') draftByRev.set(rid, rev.draftId);
        }
      }
    }
    return reconcileRun(run, entry, draftByRev);
  }
  async function readRevision(who, id) {
    if (!ID.test(String(id))) return null;
    const rev = await C.readJsonSafe(fileOf(who, 'revisions', id), null);
    if (!rev) return null;
    if (!C.plainObject(rev) || rev.id !== id) throw fail('CORRUPT');
    return rev;
  }
  async function sizeOf(file) { try { const st = await fs.lstat(file); return st.isFile() ? st.size : 0; } catch { return 0; } }
  /* GD9: 자동 삭제도 저장과 같은 경계(회원 뿌리 아래 studio/runs · revisions, 링크 · 정션 거부)를 확인한 뒤에만 한다 */
  async function safeUnlink(who, sub, id) {
    if (!ID.test(String(id)) || !['runs', 'revisions'].includes(sub)) return;
    const memberRoot = C.memberRoot(root, who.subjectHash);
    const file = fileOf(who, sub, id);
    const rel = path.relative(path.join(dirOf(who), sub), file);
    if (rel.startsWith('..') || path.isAbsolute(rel) || rel.includes(path.sep)) return;
    try {
      await C.assertNotSymlink(file, {checkParentsUpTo: memberRoot});
      const st = await fs.lstat(file);
      if (!st.isFile()) throw Object.assign(new Error('NOT_FILE'), {code: 'UNSAFE_PATH'});
      await fs.unlink(file);
    } catch (e) {
      if (e?.code === 'ENOENT') return;
      cleanupErrors.push({at: now(), sub, code: String(e?.code || 'UNLINK').slice(0, 40)});
      if (cleanupErrors.length > 50) cleanupErrors.shift();
    }
  }
  /*
   * 정리 계획(쓰기 전): 묶음 10개 · HTML 20판 · 총 40MB.
   * GD6: 지킬 판(keep)은 활성 판과 남는 모든 묶음 · 모든 초안의 지금 head 판이다.
   * GD7: 40MB를 넘으면 keep 밖의 과거 판부터 비우고, 그다음 오래된 비활성 묶음을 빼고, 그래도 넘으면 STORAGE_LIMIT.
   */
  async function plan(who, list, pending) {
    const dir = dirOf(who);
    const activeRun = list.active?.runId;
    const dropRuns = [];
    while (list.runs.length > MAX_RUNS) {
      const victim = [...list.runs].reverse().find(r => r.id !== activeRun) || list.runs.at(-1);
      list.runs = list.runs.filter(r => r !== victim);
      dropRuns.push(victim);
    }
    const keepSet = () => new Set([list.active?.revisionId, ...list.runs.flatMap(r => (r.drafts || []).map(d => d.head))].filter(Boolean));
    // 지금 목록이 가리키는 판들의 상태(펜딩 쓰기 우선)
    const revInfo = new Map();
    const runOfRev = new Map();
    for (const r of list.runs) for (const id of r.revisions || []) if (ID.test(String(id))) runOfRev.set(id, r.id);
    for (const id of runOfRev.keys()) {
      const file = fileOf(who, 'revisions', id);
      const staged = pending.get(file);
      const rev = staged ? staged.value : await readRevision(who, id);
      if (!rev) continue;
      revInfo.set(id, {id, at: rev.at || 0, pruned: !!rev.pruned, rev, size: staged ? bytesOf(staged.value) : await sizeOf(file)});
    }
    const pruneRev = info => {
      const next = {...info.rev, html: '', template: '', slots: {}, pruned: true};
      pending.set(fileOf(who, 'revisions', info.id), {value: next, prune: true});
      info.pruned = true; info.size = bytesOf(next); info.rev = next;
    };
    // GE5: 지킬 head(keep) 외의 살아 있는 과거 판 가운데 오래된 것부터 비워 전체 살아 있는 판이 MAX_ACTIVE_REVISIONS 이하가 되게 한다
    let keep = keepSet();
    let liveCount = [...revInfo.values()].filter(x => !x.pruned).length;
    if (liveCount > MAX_ACTIVE_REVISIONS) {
      const prunable = [...revInfo.values()].filter(x => !x.pruned && !keep.has(x.id)).sort((a, b) => a.at - b.at);
      for (const m of prunable) {
        if (liveCount <= MAX_ACTIVE_REVISIONS) break;
        pruneRev(m);
        liveCount--;
      }
    }
    const runBytes = async r => {
      const file = fileOf(who, 'runs', r.id);
      return pending.has(file) ? bytesOf(pending.get(file).value) : sizeOf(file);
    };
    const total = async () => {
      let n = bytesOf(list);
      for (const r of list.runs) n += await runBytes(r);
      for (const [id, info] of revInfo) if (list.runs.some(r => r.id === runOfRev.get(id))) n += info.size;
      return n;
    };
    if (await total() > maxBytes) {
      // 1) keep 밖 과거 판(오래된 것부터)
      keep = keepSet();
      for (const m of [...revInfo.values()].filter(x => !x.pruned && !keep.has(x.id)).sort((a, b) => a.at - b.at)) {
        if (await total() <= maxBytes) break;
        pruneRev(m);
      }
      // 2) 오래된 비활성 묶음
      while (await total() > maxBytes) {
        const victim = [...list.runs].reverse().find(r => r.id !== activeRun && !(r.revisions || []).some(id => pending.has(fileOf(who, 'revisions', id)) && !pending.get(fileOf(who, 'revisions', id)).value.pruned));
        if (!victim) break;
        list.runs = list.runs.filter(r => r !== victim);
        dropRuns.push(victim);
      }
      if (await total() > maxBytes) throw fail('STORAGE_LIMIT');
    }
    for (const r of dropRuns) {
      pending.delete(fileOf(who, 'runs', r.id));
      for (const id of r.revisions || []) pending.delete(fileOf(who, 'revisions', id));
    }
    void dir;
    return list;
  }
  /* GE17 · GG3 · r5 GA40: 목록에 적힌 모든 runs/<id>.json이 디스크에 실존할 때만 목록 밖 고아 파일을 청소한다 */
  async function sweepOrphans(who, referenced, checkpoint) {
    const dir = dirOf(who);
    for (const key of referenced) {
      if (!key.startsWith('runs/')) continue;
      try {
        const st = await fs.lstat(fileOf(who, 'runs', key.slice(5)));
        if (!st.isFile()) return;
      } catch {
        cleanupErrors.push({at: now(), sub: 'runs', code: 'CORRUPT_ORPHAN_SKIP'});
        if (cleanupErrors.length > 50) cleanupErrors.shift();
        return;
      }
    }
    for (const sub of ['runs', 'revisions']) {
      if (!checkpoint()) return;
      let names = [];
      try { names = await fs.readdir(path.join(dir, sub)); } catch { continue; }
      for (const n of names) {
        if (!checkpoint()) return;
        if (!n.endsWith('.json')) continue;
        const id = n.slice(0, -5);
        if (!ID.test(id)) continue;
        if (referenced.has(`${sub}/${id}`)) continue;
        if (!checkpoint()) return;
        await safeUnlink(who, sub, id);
      }
    }
  }
  /*
   * GD8 · GE2 · GE17 · GG2 · GG3:
   * - 아직 list.json이 가리키지 않는 새 판 · 새 묶음 파일만 먼저 쓴다(커밋 전 로그아웃 · 실패 시 기존 이력 · runs/<id>.json 무손상).
   * - 모든 checkpoint 확인 뒤 list.json을 원자 커밋하고, 그 뒤에만 기존 run 스냅샷 갱신 · 오래된 판 비우기 · 고아 파일 청소를 한다.
   * - list.json 커밋 뒤에는 각 쓰기 · 삭제 직전 checkpoint()를 다시 보고, best-effort 후속 쓰기 오류가 나도 이미 커밋된 결과를 실패로 뒤집지 않는다.
   * - work가 {ok:false}를 돌려주면 아무것도 쓰지 않는다.
   */
  async function transaction(who, work, checkpoint) {
    const keysOf = l => new Set(l.runs.flatMap(r => [
      `runs/${r.id}`,
      ...(r.revisions || []).map(id => `revisions/${id}`),
      ...(r.drafts || []).flatMap(d => [d?.head, ...(d?.revisions || [])]).filter(Boolean).map(id => `revisions/${id}`),
    ].filter(Boolean)));
    const out = await C.withFileLock(lockOf(who), async () => {
      const listFile = path.join(dirOf(who), 'list.json');
      const list = await readList(who);
      let hasAnchor = true;
      try { await fs.lstat(listFile); } catch (e) { if (e?.code === 'ENOENT') hasAnchor = false; else throw e; }
      const before = keysOf(list);
      const beforeFiles = new Set([...before].map(key => { const [sub, id] = key.split('/'); return fileOf(who, sub, id); }));
      const pending = new Map();
      const tx = {
        list,
        async readRun(id) { const f = fileOf(who, 'runs', id); return pending.has(f) ? structuredClone(pending.get(f).value) : readRun(who, id, tx.list); },
        async readRevision(id) { const f = fileOf(who, 'revisions', id); return pending.has(f) ? structuredClone(pending.get(f).value) : readRevision(who, id); },
        async writeRun(run) { if (!checkpoint()) throw fail('AUTH_CHANGED'); if (!ID.test(run.id)) throw fail('VALUE'); pending.set(fileOf(who, 'runs', run.id), {value: run}); },
        async writeRevision(rev) { if (!checkpoint()) throw fail('AUTH_CHANGED'); if (!ID.test(rev.id)) throw fail('VALUE'); pending.set(fileOf(who, 'revisions', rev.id), {value: rev}); },
      };
      const result = await work(tx);
      if (result && result.ok === false) return result;
      if (!checkpoint()) throw fail('AUTH_CHANGED');
      await plan(who, tx.list, pending);
      const isRevFile = f => f.includes(`${path.sep}revisions${path.sep}`);
      const newFiles = [], existingUpdates = [], prunedRevs = [];
      for (const [file, entry] of pending.entries()) {
        if (entry.prune) prunedRevs.push(file);
        else if (beforeFiles.has(file)) existingUpdates.push(file);
        else newFiles.push(file);
      }
      // Fable r4 · GF2: 첫 저장 기준점과 최종 list.json 커밋 모두 writeJson(..., {checkpoint})로 renameSync 직전 세션을 동기 재검증한다
      if (!hasAnchor && newFiles.length > 0) {
        if (!checkpoint()) throw fail('AUTH_CHANGED');
        await writeJson(listFile, emptyList(), root, {checkpoint});
      }
      // 1단계: 새 판 → 새 묶음(아직 목록에 없는 파일만 쓰므로 기존 이력을 덮지 않는다)
      newFiles.sort((a, b) => (isRevFile(a) ? 0 : 1) - (isRevFile(b) ? 0 : 1));
      const writtenNew = [];
      try {
        for (const file of newFiles) {
          if (!checkpoint()) throw fail('AUTH_CHANGED');
          // r6 H1 · GH5: 새 판 · 새 묶음 파일도 renameSync 직전 세션 · 초기화 세대를 동기 재검증한다
          await writeJson(file, pending.get(file).value, root, {checkpoint});
          writtenNew.push(file);
        }
        // 2단계(GF2): 최종 세션 확인 + renameSync 직전 동기 checkpoint 뒤 list.json 원자 커밋
        if (!checkpoint()) throw fail('AUTH_CHANGED');
        await writeJson(listFile, tx.list, root, {checkpoint});
      } catch (err) {
        if (checkpoint()) {
          for (const file of writtenNew) {
            if (!checkpoint()) break;
            const sub = isRevFile(file) ? 'revisions' : 'runs';
            const id = path.basename(file, '.json');
            await safeUnlink(who, sub, id);
          }
        }
        throw err;
      }
      // 3단계(GG2 · GG3 · GF2): 커밋 성공 뒤 각 쓰기 · 삭제마다 checkpoint()를 다시 보고, best-effort 동기화 실패는 기록만 남긴다
      const postCommitWrite = async (file, val, sub) => {
        try {
          await writeJson(file, val, root, {checkpoint});
        } catch (e) {
          cleanupErrors.push({at: now(), sub, code: String(e?.code || 'POST_COMMIT').slice(0, 40)});
          if (cleanupErrors.length > 50) cleanupErrors.shift();
        }
      };
      for (const file of existingUpdates) {
        if (!checkpoint()) throw fail('AUTH_CHANGED');
        await postCommitWrite(file, pending.get(file).value, 'runs');
      }
      for (const file of prunedRevs) {
        if (!checkpoint()) throw fail('AUTH_CHANGED');
        await postCommitWrite(file, pending.get(file).value, 'revisions');
      }
      const after = keysOf(tx.list);
      for (const key of before) {
        if (after.has(key)) continue;
        if (!checkpoint()) throw fail('AUTH_CHANGED');
        const [sub, id] = key.split('/');
        await safeUnlink(who, sub, id);
      }
      if (!checkpoint()) throw fail('AUTH_CHANGED');
      await sweepOrphans(who, after, checkpoint);
      if (!checkpoint()) throw fail('AUTH_CHANGED');
      return result;
    }, {rootBoundary: root, timeoutMs: 10_000});
    if (!checkpoint()) throw fail('AUTH_CHANGED');
    return out;
  }
  /* 시험 · 진단: list.json과 runs · revisions의 총 바이트(GE19) */
  async function studioBytes(who) {
    const dir = dirOf(who);
    let total = await sizeOf(path.join(dir, 'list.json'));
    for (const sub of ['runs', 'revisions']) {
      let names = [];
      try { names = await fs.readdir(path.join(dir, sub)); } catch { continue; }
      for (const n of names) total += await sizeOf(path.join(dir, sub, n));
    }
    return total;
  }
  return {readList, readScopedRunForRevision, readRevisionStrict, readRun, readRevision, transaction, dirOf, safeUnlink, studioBytes, cleanupErrors};
}

// ───────────── 엔진 ─────────────

const newId = prefix => `${prefix}-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
const cleanTitle = (v, fallback) => C.clean(v, 120) || fallback;
const cleanSections = (v, fallback) => (Array.isArray(v) && v.every(x => typeof x === 'string') ? v : (fallback || [])).map(x => C.clean(x, 60)).filter(Boolean).slice(0, 16);
const scopeOf = v => ({
  useCanon: v?.useCanon !== false,
  useBrand: v?.useBrand !== false,
  ...(v && Object.hasOwn(v, 'useRefs') && v.useRefs !== undefined ? {useRefs: v.useRefs !== false} : {}),
});
const SEVERITIES = new Set(['P1', 'P2', 'P3']);
/* GH5 · r6 GH11: LLM · 이미지 호출이 돌려준 과금 · 정산 메타를 요청 ID별로 유지하고 정산 대기 요청 ID 목록을 별도 반환한다 */
function billingOf(...items) {
  let charged = 0, hasCharged = false, settlementPending = false, meterOverrun = false, estimatedAtCeiling = false, lastRequestId = null;
  const pendingRequestIds = [];
  const billingRequests = [];
  const seenReq = new Map();
  const addPending = rid => { if (typeof rid === 'string' && rid && !pendingRequestIds.includes(rid)) pendingRequestIds.push(rid); };
  const addReq = rec => {
    if (!rec || typeof rec.requestId !== 'string' || !rec.requestId) return;
    if (seenReq.has(rec.requestId)) {
      const cur = seenReq.get(rec.requestId);
      if (rec.settlementPending === true) cur.settlementPending = true;
      if (rec.meterOverrun === true) cur.meterOverrun = true;
      if (rec.estimatedAtCeiling === true) cur.estimatedAtCeiling = true;
      return;
    }
    const copy = {
      requestId: rec.requestId,
      ...(Number.isSafeInteger(rec.chargedMicros) && rec.chargedMicros > 0 ? {chargedMicros: rec.chargedMicros} : {}),
      ...(rec.settlementPending === true ? {settlementPending: true} : {}),
      ...(rec.meterOverrun === true ? {meterOverrun: true} : {}),
      ...(rec.estimatedAtCeiling === true ? {estimatedAtCeiling: true} : {}),
    };
    seenReq.set(rec.requestId, copy);
    billingRequests.push(copy);
  };
  for (const r of items) {
    if (!r || typeof r !== 'object') continue;
    if (Number.isSafeInteger(r.chargedMicros) && r.chargedMicros > 0) { charged += r.chargedMicros; hasCharged = true; }
    if (r.settlementPending === true) settlementPending = true;
    if (r.meterOverrun === true) meterOverrun = true;
    if (r.estimatedAtCeiling === true) estimatedAtCeiling = true;
    if (typeof r.requestId === 'string' && r.requestId) lastRequestId = r.requestId;
    if (Array.isArray(r.pendingRequestIds)) for (const id of r.pendingRequestIds) addPending(id);
    if (Array.isArray(r.billingRequests) && r.billingRequests.length) {
      for (const b of r.billingRequests) { addReq(b); if (b?.settlementPending === true) addPending(b.requestId); }
    } else if (Array.isArray(r.slotBilling) && r.slotBilling.length) {
      for (const b of r.slotBilling) { addReq(b); if (b?.settlementPending === true) addPending(b.requestId); }
    } else if (typeof r.requestId === 'string' && r.requestId) {
      addReq(r);
      if (r.settlementPending === true) addPending(r.requestId);
    }
  }
  const requestId = pendingRequestIds.length ? pendingRequestIds[pendingRequestIds.length - 1] : lastRequestId;
  return {
    ...(hasCharged ? {chargedMicros: charged} : {}),
    ...(settlementPending ? {settlementPending: true} : {}),
    ...(meterOverrun ? {meterOverrun: true} : {}),
    ...(estimatedAtCeiling ? {estimatedAtCeiling: true} : {}),
    ...(requestId ? {requestId} : {}),
    ...(pendingRequestIds.length ? {pendingRequestIds} : {}),
    ...(billingRequests.length ? {billingRequests} : {}),
  };
}
const hasSecretText = v => (Array.isArray(v) ? v.some(x => typeof x === 'string' && C.hasSecret(x)) : (typeof v === 'string' && C.hasSecret(v)));
const ASKS_IMAGE_REMOVAL = /(?:그림|이미지|사진|일러스트|슬롯|image|images|img|photo|photos|picture|pictures|slot|slots)[^\n]{0,24}(?:빼|제거|삭제|지워|지우|없애|없이|생략|치워|치우|remove|delete|drop|without|omit|strip)|(?:빼|제거|삭제|지워|지우|없애|생략|치워|치우|remove|delete|drop|without|omit|strip)[^\n]{0,24}(?:그림|이미지|사진|일러스트|슬롯|image|images|img|photo|photos|picture|pictures|slot|slots)/i;
const NEG_IMAGE_REMOVAL = /(?:(?:삭제|제거|지우|지워|빼|없애|치우|치워|생략)\s*(?:하지\s*말|지\s*말|말고|말아|금지|안\s*돼|않고|없이)|(?:그대로|유지|남겨|살려|보존)\s*(?:해|하|두|둬|놓)|(?:don'?t|do\s+not|never|avoid|without)\s+(?:remove|delete|drop|omit|strip)|keep\s+(?:the\s+)?(?:all\s+)?(?:image|images|photo|photos|picture|pictures|slot|slots))/i;
const ALL_IMAGE_REMOVAL = /(?:(?:모든|전체|전부|다|all)\s*(?:그림|이미지|사진|일러스트|슬롯|image|images|photo|photos|picture|pictures|slot|slots)|(?:그림|이미지|사진|일러스트|슬롯|image|images|photo|photos|picture|pictures|slot|slots)(?:을|를|은|는)?\s*(?:모두|전부|전체|다)\s*(?:빼|제거|삭제|지워|지우|없애|생략))/i;
const CLAUSE_SPLIT_RE = /(?:\bbut\b|\bwhile\b|[,;\n!?]+|\.(?:\s+|$)|(?<=말고)\s+|(?<=\S)(?:하고|하며|하지만|지만|는데)\s+)/i;
const ORDINAL_PATTERNS = [
  /(?:첫\s*번?째|1\s*번(?:째)?|\bfirst\b|\b1st\b)/i,
  /(?:두\s*번?째|2\s*번(?:째)?|\bsecond\b|\b2nd\b)/i,
  /(?:세\s*번?째|3\s*번(?:째)?|\bthird\b|\b3rd\b)/i,
  /(?:마지막|\blast\b)/i,
];
const SINGLE_COUNT_RE = /(?:하나만|한\s*(?:장|개)만|1\s*(?:장|개)만|하나\s*(?:빼|제거|삭제|지워|지우|없애|생략)|한\s*(?:장|개)\s*(?:빼|제거|삭제|지워|지우|없애|생략)|\bonly\s+(?:one|1)\b|\ba\s+single\s+(?:image|photo|picture|slot)\b)/i;
const TWO_COUNT_RE = /(?:두\s*(?:장|개)|2\s*(?:장|개)|\btwo\s+(?:images|photos|pictures|slots)\b)/i;
/* r7 GH4 · r8 GA6 · GA16: 절 단위로 이미지 삭제 의도와 부정("이미지는 삭제하지 말고" / "제목은 삭제하지 말아") · 단일 대상("첫 번째 사진만 제거")을 구분해 허용 최대 삭제 개수를 계산한다 */
function imageRemovalAllowance(text, paidCount) {
  if (paidCount <= 0) return 0;
  const clauses = String(text || '').split(CLAUSE_SPLIT_RE).map(s => s.trim()).filter(Boolean);
  const pos = clauses.filter(cl => ASKS_IMAGE_REMOVAL.test(cl) && !NEG_IMAGE_REMOVAL.test(cl));
  if (!pos.length) return 0;
  if (pos.some(cl => ALL_IMAGE_REMOVAL.test(cl))) return paidCount;
  let allowed = 0;
  for (const cl of pos) {
    const ordinals = ORDINAL_PATTERNS.filter(re => re.test(cl)).length;
    if (ordinals > 0) allowed += ordinals;
    else if (SINGLE_COUNT_RE.test(cl)) allowed += 1;
    else if (TWO_COUNT_RE.test(cl)) allowed += 2;
    else return paidCount;
  }
  return Math.min(paidCount, allowed);
}
const countP1 = j => (Array.isArray(j?.issues) ? j.issues.filter(i => i?.severity === 'P1').length : 0);
const imgSrcOf = tag => /\bsrc="([^"]+)"/i.exec(String(tag || ''))?.[1] || '';

function createDesignEngine({root, llm, images = null, now = Date.now, maxStudioBytes = MAX_STUDIO_BYTES, writeJson} = {}) {
  if (!root) throw new TypeError('root required');
  const store = createStudioStore({root, now, maxBytes: maxStudioBytes, ...(writeJson ? {writeJson} : {})});

  const AUTH_STOP = new Set(['AUTH_CHANGED', 'account_changed', 'authentication_required']);
  const isAuthStop = r => AUTH_STOP.has(r?.code) || AUTH_STOP.has(r?.reason);

  /* GD12 · GE18 · Carbon-F1 · r6 H2 · GH2: 심판 답의 모든 issues 항목과 비밀값을 검증하고, 세션 변경은 AUTH_CHANGED로 전달한다 */
  async function judgeTurn({html, format, author, isCurrent, preferred, lockedMode = null}) {
    const judge = typeof llm.pickJudge === 'function' ? llm.pickJudge(author, preferred, lockedMode) : null;
    if (!judge) return null;
    if (!isCurrent()) return {ok: false, crossVendor: judge.crossVendor, code: 'AUTH_CHANGED'};
    // GE4: 심판 모델로 보내기 전 HTML에 비밀값이 있으면 즉시 차단한다
    C.assertNoSecret(html);
    const prompt = ['당신은 AI가 만든 화면 시안의 뻔한 티(슬롭)를 잡아내는 엄격한 디자인 심판입니다. 이 시안을 만든 모델과 별개로 판단합니다.',
      '보라색 그라데이션, 똑같은 3열 카드 반복, 낮은 대비, 잘린 글, 의미 없는 수식어, 자리표시자, 한국어 어색함, 모바일 배치 문제를 봅니다.',
      'P1은 고객이 바로 겪는 결함, P2는 품질 문제, P3는 다듬을 점입니다. score는 0~100입니다.', `포맷: ${FORMAT_LABEL[format]}`, '', 'HTML:', html].join('\n');
    C.assertNoSecret(prompt);
    const res = await llm.runJson({prompt, schema: judgeSchema, isCurrent, only: {mode: judge.mode, provider: judge.provider}, maxTokens: 4096, preferred, ...(lockedMode ? {lockedMode} : {})});
    const bill = billingOf(res);
    if (!isCurrent() || isAuthStop(res)) return {ok: false, crossVendor: judge.crossVendor, code: 'AUTH_CHANGED', ...bill};
    if (!res?.ok) return {ok: false, crossVendor: judge.crossVendor, code: res?.code || 'AI', ...bill};
    const v = res.value;
    const validIssue = i => C.plainObject(i)
      && typeof i.severity === 'string' && SEVERITIES.has(i.severity)
      && typeof i.message === 'string' && !!C.clean(i.message, 240)
      && (i.code === undefined || (typeof i.code === 'string' && !!C.clean(i.code, 40)));
    const valid = C.plainObject(v)
      && Number.isInteger(v.score) && v.score >= 0 && v.score <= 100
      && Array.isArray(v.issues) && v.issues.length <= 12
      && v.issues.every(validIssue);
    if (!valid) return {ok: false, crossVendor: judge.crossVendor, code: 'AI_SCHEMA', ...bill};
    const issues = v.issues.map(i => ({
      severity: i.severity,
      code: typeof i.code === 'string' && C.clean(i.code, 40) ? C.clean(i.code, 40) : 'JUDGE',
      message: C.clean(i.message, 240),
    }));
    // r6 H2 · GH4: 심판 issues의 message · code에 비밀값이 감지되면 해당 심판 결과를 기각해 저장 · 반환 · 보정 프롬프트 유입을 막는다
    if (v.issues.some(i => hasSecretText(i.message) || hasSecretText(i.code)) || issues.some(i => hasSecretText(i.message) || hasSecretText(i.code))) {
      return {ok: false, crossVendor: judge.crossVendor, code: 'SECRET_DETECTED', ...bill};
    }
    return {ok: true, crossVendor: judge.crossVendor, provider: res.provider, mode: res.mode, score: v.score, issues, ...bill};
  }
  /* GD16 · Carbon-F1 · r6 GH2: 저장 가능한 전체 템플릿(최대 120,000자)을 그대로 보내고, 세션 변경은 AUTH_CHANGED로 돌려준다 */
  async function fixTurn({template, issues, format, author, isCurrent, context, lockedMode = null}) {
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
    if (template.length > MAX_TEMPLATE_CHARS) return {ok: false, code: 'TOO_LARGE'};
    const prompt = [buildPrompt({...context, format, variant: context.variant}), '', '아래 시안의 결함을 고친 새 판을 돌려줍니다. [[SLOT:id]] 표시는 그대로 둡니다.',
      '결함:', ...issues.map(i => `- ${i.severity} ${i.message}`), '', '지금 시안 HTML:', template].join('\n');
    C.assertNoSecret(prompt);
    const res = await llm.runJson({prompt, schema: designSchema, isCurrent, only: author ? {mode: author.mode, provider: author.provider} : null, ...(lockedMode ? {lockedMode} : {})});
    if (!isCurrent() || isAuthStop(res)) return {ok: false, code: 'AUTH_CHANGED', ...billingOf(res)};
    return res;
  }
  const badgeOf = judge => (judge?.ok ? (judge.crossVendor ? '교차 점검 완료' : '규칙과 단일 모델 점검') : '규칙 점검 완료');
  /* 규칙 + (선택) 심판 + (필요하면) 한 번 고치기(GH6 · GH7 · Carbon-F1 · r6 H2 · H3) */
  async function quality({template, slotMarkup, slotMeta, palette, format, brandKit, canon, slopCheck, author, isCurrent, context, preferred, lockedMode = null, title, sections}) {
    const qBilling = [];
    try {
      let built = assemble(template, slotMarkup, palette, slotMeta);
      // GE4: slopCheck 여부와 무관하게 모델이 만든 HTML(이미지 제외)의 비밀값을 저장 · 심판 전에 차단한다
      if (built.html) C.assertNoSecret(H.stripEmbeddedImages(built.html, ''));
      let rules = auditDesignSlop(built.html, {format, brandKit, canon});
      if (!slopCheck) return {template, built, title, sections, billing: {}, slop: {score: rules.score, issues: rules.issues, recommendations: rules.recommendations, judge: null, fixed: false, badge: null}};
      if (!isCurrent()) throw fail('AUTH_CHANGED');
      let judge = await judgeTurn({html: H.stripEmbeddedImages(built.html, ''), format, author, isCurrent, preferred, lockedMode});
      if (judge) qBilling.push(judge);
      if (!isCurrent() || judge?.code === 'AUTH_CHANGED') throw fail('AUTH_CHANGED');
      const allIssues = [...rules.issues, ...(judge?.ok ? judge.issues : [])];
      const combined = judge?.ok ? Math.round((rules.score + judge.score) / 2) : rules.score;
      let fixed = false;
      if (allIssues.some(i => i.severity === 'P1') || combined < PASS_SCORE) {
        if (!isCurrent()) throw fail('AUTH_CHANGED');
        // GH6: 생성된 유료 이미지 슬롯 ID를 기록해 자동 수정 후보가 하나라도 지우면 거절한다
        const generatedSlotIds = built.droppedImages
          ? []
          : [...new Set(slotIdsIn(template))].filter(id => slotMeta?.[id]?.kind === 'image');
        const res = await fixTurn({template, issues: allIssues, format, author, isCurrent, context, lockedMode});
        if (res) qBilling.push(res);
        if (!isCurrent() || res?.code === 'AUTH_CHANGED') throw fail('AUTH_CHANGED');
        // r6 H2 · H3 · GH4: fixTurn 후보 HTML · 제목 · 구역명에 비밀값이 있으면 예외로 원본을 폐기하지 않고 보정 후보만 기각한다
        if (res?.ok && typeof res.value?.html === 'string'
          && !C.hasSecret(res.value.html)
          && !hasSecretText(res.value?.title)
          && !hasSecretText(res.value?.sections)) {
          const nextTemplate = H.sanitizeHomepageHtml(res.value.html, DESIGN_OPTS);
          const nextTitle = cleanTitle(res.value.title, title);
          const nextSections = cleanSections(res.value.sections, sections);
          // GD11: 원본과 같은 판은 고친 것으로 치지 않는다
          if (nextTemplate && !C.hasSecret(nextTemplate) && !hasSecretText(nextTitle) && !hasSecretText(nextSections)
            && nextTemplate.length <= MAX_TEMPLATE_CHARS && nextTemplate.trim() !== template.trim()) {
            const nextBuilt = assemble(nextTemplate, slotMarkup, palette, slotMeta);
            if (nextBuilt.html && !C.hasSecret(H.stripEmbeddedImages(nextBuilt.html, ''))) {
              const nextRules = auditDesignSlop(nextBuilt.html, {format, brandKit, canon});
              const nextSlotIds = new Set(slotIdsIn(nextTemplate));
              const imgsPreserved = !generatedSlotIds.length || (
                !nextBuilt.droppedImages
                && generatedSlotIds.every(id => {
                  if (!nextSlotIds.has(id)) return false;
                  const u = imgSrcOf(slotMarkup?.[id]);
                  return u ? nextBuilt.html.includes(u) : true;
                })
              );
              const oldRuleP1 = new Set(rules.issues.filter(i => i.severity === 'P1').map(i => i.code));
              const noNewRuleP1 = !nextRules.issues.some(i => i.severity === 'P1' && !oldRuleP1.has(i.code)) && countP1(nextRules) <= countP1(rules);
              // GF5: 총점이 올라가도 새 P1 규칙 결함이 생긴 후보는 채택하지 않는다
              if (imgsPreserved && noNewRuleP1 && nextRules.score >= rules.score) {
                // GH7 · GF6 · Carbon-F1: 후보를 채택하기 전에 재심판해 점수가 내려가거나 P1이 늘거나 재심판이 실패(!again?.ok)하면 원본을 유지한다
                let accept = true;
                let nextJudge = judge;
                if (judge?.ok) {
                  if (!isCurrent()) throw fail('AUTH_CHANGED');
                  const again = await judgeTurn({html: H.stripEmbeddedImages(nextBuilt.html, ''), format, author, isCurrent, preferred, lockedMode});
                  if (again) qBilling.push(again);
                  if (!isCurrent() || again?.code === 'AUTH_CHANGED') throw fail('AUTH_CHANGED');
                  if (again?.ok && again.score >= judge.score && countP1(again) <= countP1(judge)) nextJudge = again;
                  else accept = false;
                }
                if (accept) {
                  template = nextTemplate; built = nextBuilt; rules = nextRules; judge = nextJudge; fixed = true;
                  // GD20: 고친 판의 제목 · 구역도 검증해 함께 반영
                  title = nextTitle;
                  sections = nextSections;
                }
              }
            }
          }
        }
      }
      const score = judge?.ok ? Math.round((rules.score + judge.score) / 2) : rules.score;
      return {template, built, title, sections, billing: billingOf(...qBilling), slop: {score, issues: [...rules.issues, ...(judge?.ok ? judge.issues : [])], recommendations: rules.recommendations,
        judge: judge ? {ok: judge.ok, crossVendor: judge.crossVendor, provider: judge.provider || null} : null, fixed, badge: badgeOf(judge)}};
    } catch (e) {
      // r7 GH8: 예외 객체가 이미 담은 과금 · 요청 번호도 앞선 호출들과 합산해 유실하지 않는다
      if (e && typeof e === 'object') Object.assign(e, billingOf(...qBilling, e));
      throw e;
    }
  }
  async function makeDraft({variant, format, brief, canonBrief, brandKit, refs, slopCheck, includeImages, preferred, lockedMode = null, isCurrent, imageProviders, allowImages}) {
    const context = {format, brief, canonBrief, brandKit, refs, variant};
    const prompt = buildPrompt(context);
    C.assertNoSecret(prompt);
    const res = await llm.runJson({prompt, schema: designSchema, isCurrent, preferred, ...(lockedMode ? {lockedMode} : {})});
    if (!res?.ok) return {ok: false, code: isAuthStop(res) ? 'AUTH_CHANGED' : (res?.code || 'AI'), variant, ...billingOf(res)};
    const rawHtml = String(res.value?.html || '');
    const draftTitle = cleanTitle(res.value?.title, FORMAT_LABEL[format]);
    const draftSections = cleanSections(res.value?.sections, []);
    // GE4 · r6 H2 · GH4: 모델이 돌려준 HTML · 제목 · 구역명의 비밀값은 무해화 · 심판 · 저장 전에 바로 거절한다
    if (C.hasSecret(rawHtml) || hasSecretText(res.value?.title) || hasSecretText(res.value?.sections) || hasSecretText(draftTitle) || hasSecretText(draftSections)) {
      return {ok: false, code: 'SECRET_DETECTED', variant, ...billingOf(res)};
    }
    const template = H.sanitizeHomepageHtml(rawHtml, DESIGN_OPTS);
    if (!template) return {ok: false, code: 'AI_HTML', variant, ...billingOf(res)};
    if (C.hasSecret(template)) return {ok: false, code: 'SECRET_DETECTED', variant, ...billingOf(res)};
    if (template.length > MAX_TEMPLATE_CHARS) return {ok: false, code: 'TOO_LARGE', variant, ...billingOf(res)};
    // GD5: 무해화 뒤 템플릿에 실제로 남은 슬롯만 그림을 만든다
    const present = new Set(slotIdsIn(template));
    const slots = slotsFrom(res.value?.imageSlots).filter(x => present.has(x.id));
    if (slots.some(s => C.hasSecret(s.prompt) || C.hasSecret(s.alt))) return {ok: false, code: 'SECRET_DETECTED', variant, ...billingOf(res)};
    const slotInputById = Object.fromEntries(slots.map(x => [x.id, x]));
    const palette = brandKit?.palette || {};
    const imgMod = require('./solio-design-images.cjs');
    const svgSlots = () => slots.map(x => ({id: x.id, alt: x.alt, aspect: x.aspect, kind: 'svg', markup: imgMod.fallbackSvg(x, palette)}));
    let imageResult = {images: {requested: !!includeImages, generated: 0, fallback: slots.length, reason: 'none', message: ''}, slots: []};
    try {
      if (images && slots.length) imageResult = await images.generate({slots, includeImages, palette, isCurrent, availableProviders: imageProviders, ...(allowImages ? {allowImages} : {})});
      else if (slots.length) imageResult.slots = svgSlots();
    } catch (e) {
      if (['AUTH_CHANGED', 'account_changed', 'authentication_required'].includes(e?.code) || !isCurrent()) {
        return {ok: false, code: 'AUTH_CHANGED', variant, ...billingOf(res, e)};
      }
      // GF7: 복구 가능한 이미지 예외는 슬롯별 SVG로 대체해 유효한 HTML과 텍스트 · 이미지 과금 메타를 모두 보존한다
      const reason = e?.code === 'TIMEOUT' ? 'timeout' : 'error';
      imageResult = {
        images: {requested: !!includeImages, generated: 0, fallback: slots.length, reason: includeImages ? reason : 'none', message: includeImages ? (imgMod.REASON_TEXT[reason] || '') : '', ...billingOf(e)},
        slots: svgSlots(),
      };
    }
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', variant, ...billingOf(res, imageResult.images)};
    const slotMarkup = Object.fromEntries(imageResult.slots.map(x => [x.id, x.markup]));
    const slotMeta = slotMetaOf(Object.fromEntries(imageResult.slots.map(x => [x.id, {kind: x.kind, alt: x.alt || slotInputById[x.id]?.alt, aspect: x.aspect || slotInputById[x.id]?.aspect, mime: x.mime, bytes: x.bytes}])));
    const author = {mode: res.mode, provider: res.provider};
    const effLockedMode = lockedMode || (res.mode === 'cli' || res.mode === 'byok' ? res.mode : null);
    let q;
    try {
      q = await quality({template, slotMarkup, slotMeta, palette, format, brandKit, canon: canonBrief, slopCheck, author, isCurrent, context, preferred, lockedMode: effLockedMode,
        title: draftTitle, sections: draftSections});
    } catch (e) {
      if (e?.code === 'SECRET_DETECTED' || e?.code === 'AUTH_CHANGED') return {ok: false, code: e.code, variant, ...billingOf(res, imageResult.images, e)};
      if (e && typeof e === 'object') Object.assign(e, billingOf(res, imageResult.images, e));
      throw e;
    }
    if (!q.built.html) return {ok: false, code: 'TOO_LARGE', variant, ...billingOf(res, imageResult.images, q.billing)};
    const imagesMeta = imagesMetaFor(q.template, slotMeta, {dropped: q.built.droppedImages, base: imageResult.images});
    const warnings = [];
    if (q.built.droppedImages) warnings.push('이미지 용량이 커서 맞춤 SVG로 채웠습니다.');
    if (imagesMeta.message) warnings.push(imagesMeta.message);
    return {ok: true, variant, title: q.title, sections: q.sections, template: q.template, html: q.built.html, slotMeta, slop: q.slop, images: imagesMeta, warnings,
      author: {...author, vendor: res.vendor || null}, chargedMicros: res.chargedMicros ?? null, billing: billingOf(res, imageResult.images, q.billing)};
  }

  /* 시안 만들기. count 1~2(초안 A · B). checkpoint는 디스크 쓰기 직전 로그인 확인. scope는 정본 · 브랜드 · 참고 사용 범위(GC13 · GE1) */
  async function generate(who, {format, brief = '', canonBrief = null, brandKit = null, refs = [], slopCheck = true, includeImages = false, preferred = 'auto', count = 2, isCurrent = () => true,
    imageProviders = null, origin = 'ui', scope = null, allowImages = null} = {}) {
    if (!FORMATS.includes(format)) return {ok: false, code: 'VALUE'};
    const text = C.cleanMulti(brief, 2000);
    if (C.hasSecret(text)) return {ok: false, code: 'SECRET_DETECTED'};
    // GE1: 프롬프트를 짓기 전에 scope({useCanon, useBrand, useRefs})로 비활성 재료를 가린다
    const sc = scopeOf(scope);
    const effCanon = sc.useCanon ? canonBrief : null;
    const effBrand = sc.useBrand ? brandKit : null;
    const effRefs = sc.useRefs !== false ? refs : [];
    const n = count === 1 ? 1 : 2;
    const drafts = [];
    const draftsBilling = () => billingOf(...drafts.map(d => d.billing || d));
    // r6 GH2: 요청 시작 시 안내된 실행 모드(cli · byok)를 생성 요청 전체에 고정해 도중 구독 이탈 시 BYOK로 전환하지 않고 중단한다
    const initMode = typeof llm.describe === 'function' ? llm.describe({preferred})?.mode : null;
    let lockedMode = initMode === 'cli' || initMode === 'byok' ? initMode : null;
    for (const variant of ['A', 'B'].slice(0, n)) {
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', ...draftsBilling()};
      let d;
      try {
        d = await makeDraft({variant, format, brief: text, canonBrief: effCanon, brandKit: effBrand, refs: effRefs, slopCheck, includeImages, preferred, lockedMode, isCurrent, imageProviders, allowImages});
      } catch (e) {
        // r7 GH7: 두 번째 초안이 예외를 던져도 첫 번째 초안에서 발생한 비용 · 요청 번호를 합산해 전달한다
        if (e && typeof e === 'object') Object.assign(e, billingOf(...drafts.map(x => x.billing || x), e));
        throw e;
      }
      drafts.push(d);
      if (!lockedMode && (d?.author?.mode === 'cli' || d?.author?.mode === 'byok')) lockedMode = d.author.mode;
      // r5 GA21 · r6 GH2: AUTH_CHANGED 또는 구독 고정 도중 구독 도구 이탈(NO_AI · NO_CLI)은 BYOK 전환 없이 즉시 중단한다
      if (!d.ok && (d.code === 'AUTH_CHANGED' || (lockedMode === 'cli' && (d.code === 'NO_AI' || d.code === 'NO_CLI')))) {
        return {ok: false, code: d.code, ...draftsBilling()};
      }
    }
    const good = drafts.filter(d => d.ok);
    if (!good.length) return {ok: false, code: drafts[0]?.code || 'AI', ...draftsBilling()};
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', ...draftsBilling()};
    const runId = newId('run');
    const at = now();
    let saved;
    try {
      saved = await store.transaction(who, async tx => {
        const run = {v: 1, id: runId, at, format, brief: text, origin, scope: sc, drafts: []};
        for (const d of good) {
          const revisionId = newId('rev');
          const rev = {v: 1, id: revisionId, runId, draftId: d.variant, parent: null, at, format, title: d.title, sections: d.sections, html: d.html, template: d.template,
            slots: d.slotMeta, slop: d.slop, images: d.images, warnings: d.warnings, author: d.author, instruction: null, scope: sc, pruned: false};
          await tx.writeRevision(rev);
          run.drafts.push({draftId: d.variant, title: d.title, head: revisionId, revisions: [revisionId], slopScore: d.slop.score});
        }
        await tx.writeRun(run);
        tx.list.runs.unshift({id: runId, at, format, origin, brief: text.slice(0, 120), revisions: run.drafts.flatMap(x => x.revisions), drafts: run.drafts.map(x => ({draftId: x.draftId, head: x.head, title: x.title, slopScore: x.slopScore, revisions: [...x.revisions]}))});
        tx.list.active = {runId, draftId: run.drafts[0].draftId, revisionId: run.drafts[0].head};
        return run;
      }, isCurrent);
    } catch (e) {
      if (e?.code === 'STORAGE_LIMIT' || e?.code === 'AUTH_CHANGED' || e?.code === 'CORRUPT') return {ok: false, code: e.code, ...draftsBilling()};
      if (e && typeof e === 'object') Object.assign(e, draftsBilling());
      throw e;
    }
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', ...draftsBilling()};
    const failed = drafts.filter(d => !d.ok).map(d => ({draftId: d.variant, code: d.code, ...billingOf(d)}));
    // GG2: 생성 성공 응답과 개별 초안에 과금 · 정산 메타를 일관되게 전파한다(부분 성공 포함, 호출당 1회 합산)
    return {ok: true, runId: saved.id, format, failed, ...draftsBilling(), drafts: good.map((d, i) => ({draftId: d.variant, revisionId: saved.drafts[i].head, title: d.title, sections: d.sections, html: d.html,
      slop: d.slop, images: d.images, warnings: d.warnings, author: d.author, ...billingOf(d.billing)}))};
  }
  async function revise(who, {revisionId, instruction, slopCheck = true, preferred = 'auto', isCurrent = () => true, brandKit = null, canonBrief = null, refs = []} = {}) {
    const text = C.cleanMulti(instruction, 2000);
    if (!text) return {ok: false, code: 'VALUE'};
    if (C.hasSecret(text)) return {ok: false, code: 'SECRET_DETECTED'};
    // r6 GH7: 모델 호출 전에 목록 읽기 오류(CORRUPT 등)를 전파하고, 묶음과 대상 판이 현재 목록에 속하는지 먼저 확인한다
    let curList;
    try { curList = await store.readList(who); }
    catch (e) {
      if (e?.code === 'CORRUPT' || e?.code === 'SYMLINK_FORBIDDEN') return {ok: false, code: e.code};
      throw e;
    }
    const base = await store.readRevision(who, revisionId);
    if (!base || base.pruned || !base.template) return {ok: false, code: 'NOT_FOUND'};
    // GD16: 조용히 자르지 않는다
    if (base.template.length > MAX_TEMPLATE_CHARS) return {ok: false, code: 'TOO_LARGE'};
    const baseEntry = curList.runs.find(r => r.id === base.runId);
    if (!baseEntry || !(baseEntry.revisions || []).includes(base.id)) return {ok: false, code: 'NOT_FOUND'};
    // GE6 · GH2: 사용자가 보고 고치려 한 판(revisionId) 자체가 현재 head여야 한다. 이미 다른 창이 R2를 저장했으면 LLM 호출 전과 커밋 시점 모두 VERSION_CONFLICT로 막는다
    const baseRun = await store.readRun(who, base.runId, curList);
    const baseDraft = baseRun?.drafts?.find(x => x.draftId === base.draftId);
    const baseListDraft = baseEntry.drafts?.find(x => x.draftId === base.draftId);
    if (!baseDraft || !baseListDraft) return {ok: false, code: 'NOT_FOUND'};
    const expectedHead = base.id;
    if (baseDraft.head !== expectedHead || baseListDraft.head !== expectedHead) return {ok: false, code: 'VERSION_CONFLICT'};
    // GE1: revise도 원 판/묶음의 scope({useCanon, useBrand, useRefs})를 읽어 비활성 재료를 프롬프트에서 가린다
    const sc = scopeOf(base.scope || baseRun?.scope);
    const effCanon = sc.useCanon ? canonBrief : null;
    const effBrand = sc.useBrand ? brandKit : null;
    const effRefs = sc.useRefs !== false ? refs : [];
    const context = {format: base.format, brief: text, canonBrief: effCanon, brandKit: effBrand, refs: effRefs, variant: base.draftId};
    const prompt = ['당신은 시니어 프로덕트 디자이너입니다. 아래 시안 HTML을 요청대로 고친 새 판을 돌려줍니다. 요청과 상관없는 부분은 그대로 둡니다. [[SLOT:id]] 표시는 그대로 둡니다.',
      '', '지킬 것:', ...RULES.map(r => '- ' + r), '', contextBlock({canonBrief: effCanon, brandKit: effBrand, refs: effRefs}), '', '고칠 요청:', text, '', '지금 시안 HTML:', base.template].join('\n');
    C.assertNoSecret(prompt);
    const initMode = typeof llm.describe === 'function' ? llm.describe({preferred})?.mode : null;
    const lockedMode = initMode === 'cli' || initMode === 'byok' ? initMode : null;
    const res = await llm.runJson({prompt, schema: designSchema, isCurrent, preferred, ...(lockedMode ? {lockedMode} : {})});
    if (!res?.ok) return {ok: false, code: isAuthStop(res) ? 'AUTH_CHANGED' : (res?.code || 'AI'), ...billingOf(res)};
    const rawHtml = String(res.value?.html || '');
    const revTitle = cleanTitle(res.value?.title, base.title);
    const revSections = cleanSections(res.value?.sections, base.sections);
    // GE4 · r6 H2 · GH4: 수정 모델이 돌려준 HTML · 제목 · 구역명의 비밀값도 심판 · 저장 전에 차단한다
    if (C.hasSecret(rawHtml) || hasSecretText(res.value?.title) || hasSecretText(res.value?.sections) || hasSecretText(revTitle) || hasSecretText(revSections)) {
      return {ok: false, code: 'SECRET_DETECTED', ...billingOf(res)};
    }
    const template = H.sanitizeHomepageHtml(rawHtml, DESIGN_OPTS);
    if (!template) return {ok: false, code: 'AI_HTML', ...billingOf(res)};
    if (C.hasSecret(template)) return {ok: false, code: 'SECRET_DETECTED', ...billingOf(res)};
    if (template.length > MAX_TEMPLATE_CHARS) return {ok: false, code: 'TOO_LARGE', ...billingOf(res)};
    const palette = effBrand?.palette || {};
    // GD17 · GE11 · r6 GH9: 고친 템플릿에 남은 슬롯은 기존 이미지 · SVG · 메타를 복원하고, 이미지 삭제 요청이 아닌데 기존 유료 이미지가 빠지면 저장을 거절한다
    const present = new Set(slotIdsIn(template));
    const baseMarkup = recoverSlotMarkup(base);
    const baseMeta = slotMetaOf(base.slots);
    const basePaidIds = base?.images?.dropped
      ? []
      : [...new Set(slotIdsIn(base.template))].filter(id => baseMeta[id]?.kind === 'image' && /class="solio-slot-img"/.test(baseMarkup[id] || ''));
    // r7 GH4 · r8 GA6 · GA16: 절 단위 삭제 의도와 단일 대상 지정("첫 번째 사진만 제거")을 반영해 보존해야 할 최소 유료 슬롯 수를 지킨다
    const maxDrop = imageRemovalAllowance(text, basePaidIds.length);
    const minKeep = Math.max(0, basePaidIds.length - maxDrop);
    if (minKeep > 0 && basePaidIds.filter(id => present.has(id)).length < minKeep) {
      return {ok: false, code: 'AI_HTML', ...billingOf(res)};
    }
    const revSlotsById = Object.fromEntries(slotsFrom(res.value?.imageSlots).map(x => [x.id, x]));
    if (Object.values(revSlotsById).some(s => present.has(s.id) && (C.hasSecret(s.prompt) || C.hasSecret(s.alt)))) {
      return {ok: false, code: 'SECRET_DETECTED', ...billingOf(res)};
    }
    const slotMarkup = {};
    const slotMeta = {};
    for (const id of present) {
      if (baseMarkup[id]) {
        slotMarkup[id] = baseMarkup[id];
        const bm = baseMeta[id];
        const isImg = /class="solio-slot-img"/.test(baseMarkup[id]);
        slotMeta[id] = bm ? {...bm, kind: isImg ? 'image' : 'svg'} : {kind: isImg ? 'image' : 'svg'};
      } else if (baseMeta[id]) {
        slotMeta[id] = {...baseMeta[id], kind: 'svg'};
      } else if (revSlotsById[id]) {
        const s = revSlotsById[id];
        slotMeta[id] = {kind: 'svg', ...(s.alt ? {alt: s.alt} : {}), ...(s.aspect ? {aspect: s.aspect} : {})};
      }
    }
    const effLockedMode = lockedMode || (res.mode === 'cli' || res.mode === 'byok' ? res.mode : null);
    let q;
    try {
      q = await quality({template, slotMarkup, slotMeta, palette, format: base.format, brandKit: effBrand, canon: effCanon, slopCheck, author: {mode: res.mode, provider: res.provider}, isCurrent, context, preferred, lockedMode: effLockedMode,
        title: revTitle, sections: revSections});
    } catch (e) {
      if (e?.code === 'SECRET_DETECTED' || e?.code === 'AUTH_CHANGED') return {ok: false, code: e.code, ...billingOf(res, e)};
      if (e && typeof e === 'object') Object.assign(e, billingOf(res, e));
      throw e;
    }
    if (!q.built.html) return {ok: false, code: 'TOO_LARGE', ...billingOf(res, q.billing)};
    if (minKeep > 0) {
      const finalPresent = new Set(slotIdsIn(q.template));
      const keptAfter = q.built.droppedImages ? 0 : basePaidIds.filter(id => {
        if (!finalPresent.has(id)) return false;
        const u = imgSrcOf(baseMarkup[id]);
        return u ? q.built.html.includes(u) : true;
      }).length;
      if (keptAfter < minKeep) return {ok: false, code: 'AI_HTML', ...billingOf(res, q.billing)};
    }
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', ...billingOf(res, q.billing)};
    const finalMeta = Object.fromEntries(Object.entries(slotMeta).filter(([id]) => slotIdsIn(q.template).includes(id)));
    const imagesMeta = imagesMetaFor(q.template, finalMeta, {dropped: q.built.droppedImages, base: base.images});
    const id = newId('rev');
    const rev = {v: 1, id, runId: base.runId, draftId: base.draftId, parent: base.id, at: now(), format: base.format, title: q.title, sections: q.sections,
      html: q.built.html, template: q.template, slots: finalMeta, slop: q.slop, images: imagesMeta,
      warnings: [...(q.built.droppedImages ? ['이미지 용량이 커서 맞춤 SVG로 채웠습니다.'] : []), ...(imagesMeta.message ? [imagesMeta.message] : [])],
      author: {mode: res.mode, provider: res.provider, vendor: res.vendor || null}, instruction: text.slice(0, 400), scope: sc, pruned: false};
    let out;
    try {
      out = await store.transaction(who, async tx => {
        // GD15 · GE6 · GH2: 목록과 runs/<id>.json을 같은 트랜잭션에서 확인하고, LLM 실행 중 head가 바뀌었으면 VERSION_CONFLICT로 덮어쓰기를 막는다
        const entry = tx.list.runs.find(r => r.id === base.runId);
        const run = entry ? await tx.readRun(base.runId) : null;
        const d = run?.drafts?.find(x => x.draftId === base.draftId);
        const ld = entry?.drafts?.find(x => x.draftId === base.draftId);
        if (!entry || !run || !d || !ld) return {ok: false, code: 'NOT_FOUND'};
        const curBase = await tx.readRevision(base.id);
        if (d.head !== expectedHead || ld.head !== expectedHead || !curBase || curBase.pruned) return {ok: false, code: 'VERSION_CONFLICT'};
        await tx.writeRevision(rev);
        d.head = id; d.title = rev.title; d.slopScore = rev.slop.score; d.revisions = [...(d.revisions || []), id];
        await tx.writeRun(run);
        entry.revisions = [...(entry.revisions || []), id];
        ld.head = id; ld.title = rev.title; ld.slopScore = rev.slop.score; ld.revisions = [...d.revisions];
        tx.list.active = {runId: base.runId, draftId: base.draftId, revisionId: id};
        return {ok: true};
      }, isCurrent);
    } catch (e) {
      if (e?.code === 'STORAGE_LIMIT' || e?.code === 'AUTH_CHANGED' || e?.code === 'CORRUPT') return {ok: false, code: e.code, ...billingOf(res, q.billing)};
      if (e && typeof e === 'object') Object.assign(e, billingOf(res, q.billing));
      throw e;
    }
    if (!out?.ok) return {...out, ...billingOf(res, q.billing)};
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', ...billingOf(res, q.billing)};
    return {ok: true, revisionId: id, parent: base.id, html: rev.html, slop: rev.slop, title: rev.title, sections: rev.sections, images: rev.images, warnings: rev.warnings, author: rev.author, ...billingOf(res, q.billing)};
  }
  /* GD10 · GH3 · GG1 · r5 GA12 · GA45: 특정 판 선택({targetRevisionId, expectedHead})과 부모/이전 판 되돌리기({revisionId, expectedHead?})를 지원하고, 락 안에서 head 불일치 · 미래 판 중복 되돌리기는 VERSION_CONFLICT로 막는다 */
  async function revert(who, {revisionId, targetRevisionId = null, expectedHead = null, isCurrent = () => true} = {}) {
    const isTargetMode = targetRevisionId !== null && targetRevisionId !== undefined;
    const lookupId = isTargetMode ? targetRevisionId : revisionId;
    if (!ID.test(String(lookupId))) return {ok: false, code: 'NOT_FOUND'};
    const hasExpected = expectedHead !== null && expectedHead !== undefined;
    const wantHead = hasExpected ? expectedHead : (isTargetMode ? (revisionId && revisionId !== targetRevisionId ? revisionId : null) : null);
    if (isTargetMode && !wantHead) return {ok: false, code: 'VALUE'};
    if (wantHead !== null && !ID.test(String(wantHead))) return {ok: false, code: 'VERSION_CONFLICT'};
    try {
      return await store.transaction(who, async tx => {
        const listed = id => tx.list.runs.find(r => (r.revisions || []).includes(id));
        const rev = await tx.readRevision(lookupId);
        if (!rev || !listed(rev.id)) return {ok: false, code: 'NOT_FOUND'};
        const entry = tx.list.runs.find(r => r.id === rev.runId);
        const run = entry ? await tx.readRun(rev.runId) : null;
        const d = run?.drafts?.find(x => x.draftId === rev.draftId);
        const ld = entry?.drafts?.find(x => x.draftId === rev.draftId);
        if (!entry || !run || !d || !ld || !(entry.revisions || []).includes(rev.id)) return {ok: false, code: 'NOT_FOUND'};
        if (d.head !== ld.head) return {ok: false, code: 'VERSION_CONFLICT'};
        if (wantHead !== null && d.head !== wantHead) return {ok: false, code: 'VERSION_CONFLICT'};
        let pick = null;
        if (isTargetMode || (hasExpected && rev.id !== d.head)) {
          if (rev.id === d.head) return {ok: false, code: 'VERSION_CONFLICT'};
          if (rev.pruned) return {ok: false, code: 'NOT_FOUND'};
          pick = rev;
        } else if (rev.id === d.head) {
          if (rev.parent) {
            const target = await tx.readRevision(rev.parent);
            if (!target || !listed(target.id)) return {ok: false, code: 'NOT_FOUND'};
            pick = target.pruned ? null : target;
          }
        } else {
          // r6 GH6: expectedHead 없는 부모 되돌리기({revisionId})는 현재 head와 일치할 때만 허용해 다른 창의 최신 저장을 덮지 않는다
          return {ok: false, code: 'VERSION_CONFLICT'};
        }
        if (!pick) return {ok: false, code: 'NO_PARENT'};
        if (pick.runId !== entry.id || pick.draftId !== d.draftId || !(entry.revisions || []).includes(pick.id)) return {ok: false, code: 'NOT_FOUND'};
        // GD15: 목록과 묶음 파일을 함께
        d.head = pick.id; d.title = pick.title || d.title; d.slopScore = pick.slop?.score ?? d.slopScore;
        await tx.writeRun(run);
        ld.head = pick.id; ld.title = pick.title || ld.title; ld.slopScore = pick.slop?.score ?? ld.slopScore;
        if (!Array.isArray(ld.revisions) && Array.isArray(d.revisions)) ld.revisions = [...d.revisions];
        tx.list.active = {runId: pick.runId, draftId: pick.draftId, revisionId: pick.id};
        return {ok: true, revisionId: pick.id, html: pick.html, slop: pick.slop, title: pick.title};
      }, isCurrent);
    } catch (e) {
      if (e?.code === 'STORAGE_LIMIT' || e?.code === 'AUTH_CHANGED' || e?.code === 'CORRUPT') return {ok: false, code: e.code};
      throw e;
    }
  }
  async function selectDraft(who, {runId, draftId, isCurrent = () => true} = {}) {
    if (!ID.test(runId) || !['A', 'B'].includes(draftId)) return {ok: false, code: 'VALUE'};
    try {
      return await store.transaction(who, async tx => {
        const run = tx.list.runs.find(r => r.id === runId);
        const d = run?.drafts?.find(x => x.draftId === draftId);
        if (!d) return {ok: false, code: 'NOT_FOUND'};
        tx.list.active = {runId, draftId, revisionId: d.head};
        return {ok: true, runId, draftId, revisionId: d.head};
      }, isCurrent);
    } catch (e) {
      if (e?.code === 'STORAGE_LIMIT' || e?.code === 'AUTH_CHANGED' || e?.code === 'CORRUPT') return {ok: false, code: e.code};
      throw e;
    }
  }
  async function list(who, {limit = 10} = {}) {
    const l = await store.readList(who);
    const n = Number.isSafeInteger(limit) ? Math.max(1, Math.min(10, limit)) : 10;
    return {runs: l.runs.slice(0, n).map(r => ({id: r.id, at: r.at, format: r.format, origin: r.origin || 'ui', brief: r.brief || '', drafts: (r.drafts || []).map(d => ({draftId: d.draftId, revisionId: d.head, title: d.title, slopScore: d.slopScore}))})), active: l.active};
  }
  async function revision(who, id) {
    // r7 GH6: 목록에서 이미 탈락한 묶음의 판은 디스크 정리가 덜 끝났어도 반환하지 않는다
    // GA6: 전체 묶음을 읽지 않고 list.json, 대상 묶음 파일, 대상 판 파일만 한 번씩 검증해 읽는다
    if (!ID.test(String(id))) return null;
    const run = await store.readScopedRunForRevision(who, id);
    if (!run) return null;
    const rev = await store.readRevisionStrict(who, run, id);
    if (!rev || rev.pruned || rev.runId !== run.id) return null;
    return rev;
  }
  async function revisionChain(who, id) {
    // r8 GA18: 같은 묶음 · 같은 초안에 속한 판만 이력으로 따라간다
    // GA6: 대상 묶음과 사슬에 속한 판 파일만 한 번씩 읽는다
    if (!ID.test(String(id))) return [];
    const run = await store.readScopedRunForRevision(who, id);
    if (!run) return [];
    const runRevs = new Set(run.revisions || []);
    let cur = await store.readRevisionStrict(who, run, id);
    if (!cur || cur.runId !== run.id || !runRevs.has(cur.id)) return [];
    const draftId = cur.draftId;
    const draftEntry = (run.drafts || []).find(d => d.draftId === draftId);
    // GA5: 빈 draft.revisions 배열은 제한이 없는 것으로 보고 묶음 전체 판 집합을 쓴다(readRun의 reconcileRun과 일치)
    const allowedRevs = Array.isArray(draftEntry?.revisions) && draftEntry.revisions.length > 0 ? new Set(draftEntry.revisions) : runRevs;
    const out = [];
    const seen = new Set();
    while (cur && !seen.has(cur.id) && cur.runId === run.id && cur.draftId === draftId && runRevs.has(cur.id) && allowedRevs.has(cur.id) && out.length < MAX_ACTIVE_REVISIONS) {
      seen.add(cur.id);
      out.push({id: cur.id, at: cur.at, instruction: cur.instruction || null, slopScore: cur.slop?.score ?? null, pruned: !!cur.pruned});
      const next = cur.parent;
      cur = next && !seen.has(next) && runRevs.has(next) && allowedRevs.has(next) && out.length < MAX_ACTIVE_REVISIONS
        ? await store.readRevisionStrict(who, run, next) : null;
    }
    return out;
  }
  return {generate, revise, revert, selectDraft, list, revision, revisionChain, store};
}

module.exports = {createDesignEngine, auditDesignSlop, RULES, convertHtmlToReactTsx, toJsx, buildPrompt, contextBlock, insertSlots, assemble, slotsFrom, createStudioStore,
  slotIdsIn, recoverSlotMarkup, imagesMetaFor, scopeCss, parseCss, rootColors, parseCssColor, cssDeclToTailwind,
  FORMATS, FORMAT_LABEL, PASS_SCORE, MAX_RUNS, MAX_ACTIVE_REVISIONS, MAX_STUDIO_BYTES, MAX_TEMPLATE_CHARS, designSchema, judgeSchema, DESIGN_OPTS};
