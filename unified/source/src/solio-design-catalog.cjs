'use strict';
/*
 * 솔리오 디자인부 공동 템플릿 카탈로그(설계_솔리오_디자인부_공동템플릿_20261208.md 7.2절). main만 만들고, 홈페이지 제작(office-feature-homepage.cjs)이 회원에 묶어 쓴다.
 * - 읽기: GET /api/native/solio/design-templates. Authorization은 지금 로그인의 access token이다. 쿠키를 보내지 않고(credentials omit) 이동을 따르지 않는다(redirect error). 15초면 그만둔다.
 *   토큰을 받는 앞뒤와 답을 받은 뒤 같은 로그인인지 본다(solio-books.cjs와 같다). 다른 계정의 답은 버린다.
 * - 검증: 답 전체 308KB, 항목 하나 7KB. 항목 하나라도 규격(서버 게시 게이트와 같은 UTF-16 길이 · 제어 글자 · 짝 없는 서로게이트 · 비밀값 꼴)에 어긋나면 답 전체를 버리고
 *   앞의 캐시 · ETag · 상태를 그대로 둔다. 모르는 최상위 칸과 targets의 새 값은 받아 두고 'homepage'가 든 항목만 쓴다.
 * - 저장: userData/Solio/Office/<회원>/design-templates-cache.json(0600 임시 파일 + renameSync). accessMode와 etag를 함께 둔다. 링크 자리는 읽지도 쓰지도 않는다.
 * - 상태: live(이번 세션에 검증 통과한 200 또는 304), cached(이 회원의 캐시 파일만 있음), fallback(캐시도 검증된 답도 없음 · 미로그인 · 철회). fallback이면 내장 6종만 쓴다.
 * - 철회: 서버가 401 AUTH_REQUIRED · 403 CLIENT_FORBIDDEN · 403 ACCOUNT_UNAVAILABLE · 403 ENTITLEMENT_REQUIRED를 보낼 때만 캐시를 지우고 fallback으로 내리며 onAuthRevoked를 부른다.
 *   서버 code 짝이 없는 403(사내 프록시 · CDN)은 잠시 닿지 못함(NETWORK)이라 캐시를 지키고 대기 업무도 그대로 둔다.
 *   이용권 철회는 회원 폴더에 design-templates-revoked.json을 원자적으로 남기고(캐시 지우기가 EPERM이어도 재시작 뒤 옛 캐시를 읽지 않게) 메모리 표시도 따로 둔다.
 *   뒤이은 401 · 로그아웃 · 다시 로그인은 이 표시를 지우지 못하고, 서버의 정상 허용 답만 지운다.
 * - 순서: 철회 세대(revokeEpoch)와 요청 순번(fetchSeq · appliedSeq)을 refresh · background · verify가 함께 쓴다. 요청 중에 철회 · 세션 전환이 있었던 성공 답이나
 *   더 늦게 시작한 요청이 이미 반영된 뒤의 늦은 성공 답은 버린다.
 */
const fs = require('./write-guard.cjs').fs;
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {CONTROL, SECRET} = require('./solio-member-file.cjs');
const {ID: MEMBER} = require('./site-visits.cjs');

const BASE_URL = 'https://workspace.synk.im';
const CATALOG_PATH = '/api/native/solio/design-templates';
const CACHE_FILE = 'design-templates-cache.json', REVOKED_FILE = 'design-templates-revoked.json';
const MAX_BYTES = 315_392, ITEM_BYTES = 7_168, MAX_TOKEN = 16_384, TIMEOUT_MS = 15_000, MAX_TEMPLATES = 60;
const TTL_MS = 6 * 60 * 60_000, COOLDOWN_MS = 30_000;
const TPL_ID = /^tpl_[a-z0-9][a-z0-9_-]{3,47}$/;
const BUILTIN_PREFIX = 'tpl_builtin_';
const SITE_TYPES = Object.freeze(['brand', 'product', 'service', 'portfolio']);
const SURFACE = Object.freeze(['light', 'dark', 'mixed']), DENSITY = Object.freeze(['airy', 'balanced', 'compact']), RADIUS = Object.freeze(['sharp', 'soft', 'pill']);
const PALETTE_KEYS = Object.freeze(['surface', 'ink', 'accent']);
const HEX = /^#[0-9A-Fa-f]{6}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
const ACCESS = Object.freeze(['open', 'entitlement']);
/* HTTP 상태와 서버 code → 철회 종류. 표에 없는 조합은 철회가 아니다(잠시 닿지 못함) */
const REVOKE = new Map([['401 AUTH_REQUIRED', 'LOGIN'], ['403 CLIENT_FORBIDDEN', 'LOGIN'], ['403 ACCOUNT_UNAVAILABLE', 'LOGIN'], ['403 ENTITLEMENT_REQUIRED', 'ENTITLEMENT_REQUIRED']]);

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
/* 서버 게시 게이트와 같은 글 규칙: UTF-16 길이, 제어 글자 · 짝 없는 서로게이트 · 비밀값 꼴 거절. 1자 이상이면 빈칸만인 글도 거절 */
const text = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max && v.isWellFormed() && !CONTROL.test(v) && !SECRET.test(v) && (min === 0 || v.trim().length > 0);
const texts = (v, min, max, n) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(x => text(x, 1, n));
const optText = (v, max) => v === undefined || v === null || text(v, 0, max);
const iso = v => typeof v === 'string' && v.length <= 40 && text(v, 1, 40) && Number.isFinite(Date.parse(v));

/* 정제 설계도. 규격에 어긋나면 null */
function cleanBlueprint(b) {
  if (!plain(b) || !text(b.layoutArchetype, 1, 60) || !texts(b.sectionFlow, 3, 8, 60)) return null;
  const vs = b.visualSystem === undefined || b.visualSystem === null ? {} : b.visualSystem;
  if (!plain(vs)) return null;
  if ((vs.surfaceTone !== undefined && !SURFACE.includes(vs.surfaceTone)) || (vs.density !== undefined && !DENSITY.includes(vs.density)) || (vs.radiusStyle !== undefined && !RADIUS.includes(vs.radiusStyle))) return null;
  let paletteHint;
  if (vs.paletteHint !== undefined && vs.paletteHint !== null) {
    const p = vs.paletteHint;
    if (!plain(p) || !Object.keys(p).every(k => PALETTE_KEYS.includes(k)) || !Object.values(p).every(v => typeof v === 'string' && HEX.test(v))) return null;
    paletteHint = Object.fromEntries(PALETTE_KEYS.filter(k => p[k] !== undefined).map(k => [k, p[k].toUpperCase()]));
  }
  const t = b.typography, r = b.designRules;
  if (!plain(t) || !text(t.heroScale, 1, 100) || !optText(t.bodyReadability, 100) || !optText(t.hierarchyNote, 100)) return null;
  if (!plain(r) || !texts(r.adopt, 1, 4, 140) || !texts(r.avoid, 1, 4, 140)) return null;
  return {layoutArchetype: b.layoutArchetype, sectionFlow: [...b.sectionFlow],
    visualSystem: {...(vs.surfaceTone ? {surfaceTone: vs.surfaceTone} : {}), ...(vs.density ? {density: vs.density} : {}), ...(vs.radiusStyle ? {radiusStyle: vs.radiusStyle} : {}), ...(paletteHint ? {paletteHint} : {})},
    typography: {heroScale: t.heroScale, bodyReadability: t.bodyReadability || '', hierarchyNote: t.hierarchyNote || ''},
    designRules: {adopt: [...r.adopt], avoid: [...r.avoid]}};
}
/* 고객용 템플릿 한 건(5.3절 DTO). 규격에 어긋나면 null. 모르는 최상위 칸은 버리고, targets의 새 값은 그대로 받는다 */
function cleanTemplate(t) {
  if (!plain(t)) return null;
  let size;
  try { size = Buffer.byteLength(JSON.stringify(t), 'utf8'); } catch { return null; }
  if (size > ITEM_BYTES) return null;
  if (typeof t.id !== 'string' || !TPL_ID.test(t.id) || !text(t.title, 1, 60) || !text(t.summary, 1, 140)) return null;
  if (!Array.isArray(t.siteTypes) || t.siteTypes.length < 1 || t.siteTypes.length > 4 || new Set(t.siteTypes).size !== t.siteTypes.length || !t.siteTypes.every(s => SITE_TYPES.includes(s))) return null;
  if (!Array.isArray(t.targets) || t.targets.length < 1 || t.targets.length > 8 || new Set(t.targets).size !== t.targets.length || !t.targets.every(x => text(x, 1, 40))) return null;
  const moodTags = t.moodTags === undefined ? [] : t.moodTags;
  if (!texts(moodTags, 0, 6, 20)) return null;
  if (t.pinned !== undefined && typeof t.pinned !== 'boolean') return null;
  if (t.pinOrder !== undefined && t.pinOrder !== null && !(Number.isSafeInteger(t.pinOrder) && t.pinOrder >= 1 && t.pinOrder <= 1000)) return null;
  const blueprint = cleanBlueprint(t.blueprint);
  if (!blueprint) return null;
  const pv = t.provenance;
  if (!plain(pv) || !text(pv.origin, 1, 60) || typeof pv.collectedAt !== 'string' || !DAY.test(pv.collectedAt)) return null;
  if (t.publishedAt !== undefined && t.publishedAt !== null && !iso(t.publishedAt)) return null;
  return {id: t.id, title: t.title, summary: t.summary, siteTypes: [...t.siteTypes], targets: [...t.targets], moodTags: [...moodTags], pinned: t.pinned === true,
    pinOrder: t.pinned === true && Number.isSafeInteger(t.pinOrder) ? t.pinOrder : null, blueprint, provenance: {origin: pv.origin, collectedAt: pv.collectedAt}, publishedAt: t.publishedAt || null};
}
/* 정렬: 상단 고정 먼저 → pinOrder 오름차순 → publishedAt 내림차순 → id */
function sortTemplates(list) {
  const at = t => (t.publishedAt ? Date.parse(t.publishedAt) : 0);
  return [...list].sort((a, b) => (b.pinned - a.pinned) || ((a.pinOrder ?? 1e9) - (b.pinOrder ?? 1e9)) || (at(b) - at(a)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
/* 200 답 전체. 하나라도 어긋나면 null(전부 아니면 무). 'homepage'가 든 항목만 남긴다. 내장 이름 칸(tpl_builtin_)은 서버가 쓰지 못한다 */
/* requireRevision: 서버 200 답은 catalogRevision(0 이상 안전 정수)이 꼭 있어야 한다. 앞선 판이 남긴 캐시 파일만 비어 있어도 읽는다 */
function cleanCatalog(data, {requireRevision = true} = {}) {
  if (!plain(data) || data.version !== 1 || !ACCESS.includes(data.accessMode) || !Array.isArray(data.templates) || data.templates.length > MAX_TEMPLATES) return null;
  const revOK = Number.isSafeInteger(data.catalogRevision) && data.catalogRevision >= 0;
  if (requireRevision ? !revOK : (data.catalogRevision !== undefined && data.catalogRevision !== null && !revOK)) return null;
  const out = [], seen = new Set();
  for (const raw of data.templates) {
    const t = cleanTemplate(raw);
    if (!t || t.id.startsWith(BUILTIN_PREFIX) || seen.has(t.id)) return null;
    seen.add(t.id);
    if (t.targets.includes('homepage')) out.push(t);
  }
  return {accessMode: data.accessMode, catalogRevision: Number.isSafeInteger(data.catalogRevision) ? data.catalogRevision : null, templates: sortTemplates(out)};
}

// ───────────── 내장 기본 설계도 6종 ─────────────

const deepFreeze = v => { if (v && typeof v === 'object') { for (const x of Object.values(v)) deepFreeze(x); Object.freeze(v); } return v; };
const builtin = (id, title, summary, siteTypes, moodTags, layoutArchetype, sectionFlow, visualSystem, typography, adopt, avoid) => deepFreeze(cleanTemplate({id, title, summary, siteTypes, targets: ['homepage'], moodTags, pinned: false, pinOrder: null,
  blueprint: {layoutArchetype, sectionFlow, visualSystem, typography, designRules: {adopt, avoid}}, provenance: {origin: 'SYNK 기본 제공', collectedAt: '2026-12-08'}, publishedAt: '2026-12-08T00:00:00.000Z'}));
/* 네 가지 사이트 성격을 각각 두 종 이상 덮는다(7.2절). 화면 이름은 옛 꾸러미 이름을 이어 쓴다 */
const BUILTIN_DESIGN_TEMPLATES = Object.freeze([
  builtin('tpl_builtin_dark_tech', '차분한 검정 제품형', '검정 바탕과 큰 제목으로 제품의 핵심 기능을 또렷하게 보여 주는 구성', ['product', 'brand'], ['검정바탕', '큰제목', '제품중심'], 'product-dark-hero',
    ['큰 제목과 한 줄 설명, 핵심 행동 단추 하나', '제품 화면을 크게 보여 주는 영역', '핵심 기능 3칸 격자', '쓰는 사람의 짧은 효과 설명', '시작하기와 문의 영역'],
    {surfaceTone: 'dark', density: 'balanced', radiusStyle: 'soft', paletteHint: {surface: '#0B0B0C', ink: '#F3F1EC', accent: '#6E7BFF'}},
    {heroScale: '큰 제목 강조 (본문의 3배 이상, 굵은 무게, 좁은 자간)', bodyReadability: '본문 16px 이상, 줄간 1.6 이상', hierarchyNote: '첫 화면은 제목 하나와 단추 하나만 크게 둔다'},
    ['첫 화면에 제품이 하는 일을 한 문장으로 말한다', '기능 설명은 같은 크기의 칸으로 나란히 둔다'], ['어두운 바탕 위의 흐린 회색 본문', '첫 화면에 단추를 여러 개 세우는 것']),
  builtin('tpl_builtin_editorial_saas', '깔끔한 밝은 서비스형', '밝은 바탕과 읽기 쉬운 글로 서비스를 차근차근 설명하는 구성', ['service', 'product'], ['밝은바탕', '읽기쉬움', '차근차근'], 'editorial-light',
    ['서비스를 한 문장으로 말하는 첫 화면', '고객의 고민과 해결 방법', '이용 절차 3단계', '요금이나 상품 안내', '자주 묻는 질문', '문의 영역'],
    {surfaceTone: 'light', density: 'balanced', radiusStyle: 'soft', paletteHint: {surface: '#FAFAF7', ink: '#1A1A18', accent: '#2F5BEA'}},
    {heroScale: '제목은 본문의 2.5배 안팎, 보통 굵기', bodyReadability: '본문 17px 안팎, 한 줄 40자 안팎', hierarchyNote: '구역 제목과 본문의 차이를 일정하게 유지한다'},
    ['구역마다 질문 하나에 답하는 순서로 놓는다', '절차는 번호를 붙여 한눈에 보이게 한다'], ['한 구역에 너무 많은 글을 넣는 것', '배경 그림 위에 글을 겹치는 것']),
  builtin('tpl_builtin_modern_studio', '강렬한 스튜디오 브랜드형', '대담한 글자와 넓은 화면으로 브랜드의 첫인상을 강하게 남기는 구성', ['brand', 'portfolio'], ['대담함', '큰글자', '첫인상'], 'bold-brand-statement',
    ['화면을 가득 채우는 브랜드 한 문장', '브랜드가 믿는 것 세 가지', '대표 작업이나 상품 2열 비대칭 격자', '함께한 과정 소개', '연락 영역'],
    {surfaceTone: 'mixed', density: 'airy', radiusStyle: 'sharp', paletteHint: {surface: '#F4F1EA', ink: '#111111', accent: '#E0482B'}},
    {heroScale: '아주 큰 제목 (본문의 4배 이상, 굵은 무게)', bodyReadability: '본문 16px 이상, 줄간 1.6 이상', hierarchyNote: '큰 글자는 화면마다 하나만 쓴다'},
    ['첫 화면은 브랜드 문장 하나로 시선을 모은다', '구역 사이에 넉넉한 여백을 둔다'], ['읽기를 방해하는 긴 등장 움직임', '작은 글자를 여러 색으로 섞는 것']),
  builtin('tpl_builtin_local_service', '동네 가게 예약형', '위치와 시간, 예약 방법을 먼저 보여 주어 바로 찾아오게 하는 구성', ['service', 'brand'], ['예약중심', '친근함', '정보먼저'], 'local-booking',
    ['가게 이름과 예약 단추가 있는 첫 화면', '여는 시간과 위치 안내', '대표 상품이나 수업 카드', '가격 안내', '찾아오는 길과 문의'],
    {surfaceTone: 'light', density: 'compact', radiusStyle: 'soft', paletteHint: {surface: '#FFFDF8', ink: '#2A241D', accent: '#C8692E'}},
    {heroScale: '제목은 본문의 2.5배 안팎, 굵은 무게', bodyReadability: '본문 17px 이상, 숫자는 크게', hierarchyNote: '시간과 가격 같은 숫자를 제목만큼 잘 보이게 한다'},
    ['예약이나 전화 단추를 첫 화면과 끝에 한 번씩 둔다', '여는 시간과 위치를 한 묶음으로 보여 준다'], ['지도 그림만 두고 주소를 글로 적지 않는 것', '가격을 문의로만 돌리는 것']),
  builtin('tpl_builtin_minimal_portfolio', '여백 중심 포트폴리오형', '넉넉한 여백과 큰 작업 사진 자리로 작업 자체가 돋보이게 하는 구성', ['portfolio', 'brand'], ['여백중심', '작업중심', '조용함'], 'minimal-grid-portfolio',
    ['이름과 하는 일 한 줄', '대표 작업 큰 격자', '작업 방식 소개', '경력과 함께한 곳', '연락 영역'],
    {surfaceTone: 'light', density: 'airy', radiusStyle: 'sharp', paletteHint: {surface: '#FFFFFF', ink: '#161616', accent: '#8A8A85'}},
    {heroScale: '제목은 본문의 2배 안팎, 가는 무게', bodyReadability: '본문 15px 이상, 줄간 1.7', hierarchyNote: '글은 작게 두고 작업 자리를 크게 둔다'},
    ['작업 카드는 같은 비율로 넓은 간격을 두고 정렬한다', '장식은 줄이고 작업 설명은 짧게 쓴다'], ['작업 자리보다 글이 더 큰 것', '여러 색의 배경으로 구역을 나누는 것']),
  builtin('tpl_builtin_content_showcase', '콘텐츠 진열형', '여러 글과 사례를 카드로 진열해 둘러보며 고르게 하는 구성', ['portfolio', 'service'], ['카드진열', '둘러보기', '사례중심'], 'content-card-showcase',
    ['주제를 말하는 첫 화면과 분류 버튼', '추천 콘텐츠 3칸 카드', '분류별 카드 목록', '이용 후기 자리', '소식 받기와 문의 영역'],
    {surfaceTone: 'light', density: 'compact', radiusStyle: 'soft', paletteHint: {surface: '#F7F7F5', ink: '#1C1C1A', accent: '#1F8A70'}},
    {heroScale: '제목은 본문의 2.5배 안팎, 굵은 무게', bodyReadability: '카드 제목 18px 이상, 본문 15px 이상', hierarchyNote: '카드 제목 길이를 두 줄 안으로 맞춘다'},
    ['카드의 크기와 정보 순서를 모두 같게 맞춘다', '분류 버튼은 위쪽 한 줄에 모은다'], ['카드마다 다른 글꼴을 쓰는 것', '카드 안에 단추를 여러 개 넣는 것']),
]);
const BUILTIN_IDS = Object.freeze(BUILTIN_DESIGN_TEMPLATES.map(t => t.id));
/* 옛 참고 사이트 꾸러미 9곳 → 내장 설계도(꾸러미 셋이 같은 설계도 하나로 겹쳐 모인다) */
const LEGACY_PRESET_TO_BUILTIN = Object.freeze({linear: 'tpl_builtin_dark_tech', resend: 'tpl_builtin_dark_tech', vercel: 'tpl_builtin_dark_tech',
  stripe: 'tpl_builtin_editorial_saas', notion: 'tpl_builtin_editorial_saas', figma: 'tpl_builtin_editorial_saas',
  framer: 'tpl_builtin_modern_studio', raycast: 'tpl_builtin_modern_studio', zed: 'tpl_builtin_modern_studio'});
const PACK_TO_BUILTIN = Object.freeze({dark_tech: 'tpl_builtin_dark_tech', editorial_saas: 'tpl_builtin_editorial_saas', modern_studio: 'tpl_builtin_modern_studio'});
/* 그 성격의 내장 설계도. 그 성격을 앞에 둔 것이 먼저다 */
const builtinsFor = siteType => BUILTIN_DESIGN_TEMPLATES.map(t => [t, t.siteTypes.indexOf(siteType)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([t]) => t);
const isServerTemplateId = id => typeof id === 'string' && TPL_ID.test(id) && !id.startsWith(BUILTIN_PREFIX);

// ───────────── 회원별 캐시 파일 ─────────────

/* userData부터 파일까지 링크 · 정션이 아닌 폴더인지(아직 없는 자리는 괜찮다). 파일은 하드 링크가 아니어야 한다 */
function safeChain(userData, parts, {file = false} = {}) {
  let at = userData;
  try { const st = fs.lstatSync(at); if (st.isSymbolicLink() || !st.isDirectory()) return false; } catch (e) { return e.code === 'ENOENT'; }
  for (const [i, part] of parts.entries()) {
    at = path.join(at, part);
    let st;
    try { st = fs.lstatSync(at); } catch (e) { return e.code === 'ENOENT'; }
    const last = file && i === parts.length - 1;
    if (st.isSymbolicLink() || (last ? !st.isFile() || st.nlink > 1 : !st.isDirectory())) return false;
  }
  return true;
}
function cacheParts(member) { return ['Solio', 'Office', member, CACHE_FILE]; }
function markerParts(member) { return ['Solio', 'Office', member, REVOKED_FILE]; }
/* 이용권 철회 표시 파일이 있는지. 링크 · 깨진 파일 등 자리에 무엇이든 있으면 철회로 본다(안전한 쪽).
   위 폴더에 링크 · 정션이 끼어 있으면 그 너머를 들여다보지 않고 철회로 본다(GA3) */
function revokedOnDisk(userData, member) {
  const parts = markerParts(member);
  if (!safeChain(userData, parts.slice(0, -1))) return true;
  try { fs.lstatSync(path.join(userData, ...parts)); return true; } catch (e) { return e.code !== 'ENOENT'; }
}
/* 이용권 철회 표시를 원자적으로 남긴다(0600 임시 파일 + renameSync). 링크 자리에는 쓰지 않는다 */
function writeMarker(userData, member, revokedAt) {
  const parts = markerParts(member), folder = path.join(userData, ...parts.slice(0, -1));
  try {
    if (!safeChain(userData, parts.slice(0, -1))) return false;
    fs.mkdirSync(folder, {recursive: true, mode: 0o700});
    const temp = path.join(folder, '.' + REVOKED_FILE + '.' + randomUUID() + '.tmp');
    try {
      const fd = fs.openSync(temp, 'wx', 0o600);
      try { fs.writeSync(fd, JSON.stringify({version: 1, code: 'ENTITLEMENT_REQUIRED', revokedAt})); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      if (!safeChain(userData, parts.slice(0, -1))) return false;
      fs.renameSync(temp, path.join(folder, REVOKED_FILE));
      return true;
    } finally { try { fs.rmSync(temp, {force: true}); } catch { /* 남은 임시 파일은 읽지 않는다 */ } }
  } catch { return false; }
}
/* 철회 표시를 지운다. 위 폴더에 링크 · 정션이 끼어 있으면 그 너머의 파일을 지우지 않는다(GA3). 표시 자리 자체가 링크면 링크만 지운다(rmSync는 링크를 따라가지 않는다) */
function removeMarker(userData, member) {
  const parts = markerParts(member);
  if (!safeChain(userData, parts.slice(0, -1))) return false;
  try { fs.rmSync(path.join(userData, ...parts), {force: true}); return true; } catch { return false; }
}
function readCache(userData, member) {
  const parts = cacheParts(member), file = path.join(userData, ...parts);
  // 이용권 철회 표시가 있으면 옛 캐시 파일이 남아 있어도 읽지 않는다(지우기에 실패한 철회 · 앱 재시작)
  if (revokedOnDisk(userData, member)) return null;
  if (!safeChain(userData, parts, {file: true})) return null;
  let raw;
  try { if (fs.statSync(file).size > MAX_BYTES * 2) return null; raw = fs.readFileSync(file, 'utf8'); } catch { return null; }
  let v;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!plain(v) || v.revoked === true || v.v !== 1 || !ACCESS.includes(v.accessMode) || !Number.isSafeInteger(v.fetchedAt) || !Array.isArray(v.templates)) return null;
  const etag = typeof v.etag === 'string' && validEtag(v.etag) ? v.etag : null;
  const got = cleanCatalog({version: 1, accessMode: v.accessMode, catalogRevision: v.catalogRevision ?? null, templates: v.templates}, {requireRevision: false});
  return got ? {...got, etag, fetchedAt: v.fetchedAt} : null;
}
async function writeCache(userData, member, value, current) {
  const parts = cacheParts(member), folder = path.join(userData, ...parts.slice(0, -1)), target = path.join(folder, CACHE_FILE);
  if (!safeChain(userData, parts.slice(0, -1))) throw new Error('STORAGE');
  await fs.promises.mkdir(folder, {recursive: true, mode: 0o700});
  if (!safeChain(userData, parts, {file: true})) throw new Error('STORAGE');
  const temp = path.join(folder, '.' + CACHE_FILE + '.' + randomUUID() + '.tmp');
  try {
    const handle = await fs.promises.open(temp, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify(value), 'utf8'); await handle.sync(); } finally { await handle.close(); }
    // 이름 바꾸기 바로 앞에 로그인과 자리를 다시 본다(이 뒤로는 기다림이 없다)
    if (!current() || !safeChain(userData, parts, {file: true})) throw new Error('AUTH_CHANGED');
    fs.renameSync(temp, target);
  } finally { await fs.promises.rm(temp, {force: true}).catch(() => {}); }
}
/* 캐시를 지운다. 지우지 못하면(EPERM 등) 철회 표시로 덮고, 그것도 안 되면 비운다. 지웠거나 무력화했으면 참 */
function removeCache(userData, member) {
  const parts = cacheParts(member), file = path.join(userData, ...parts);
  if (!safeChain(userData, parts, {file: true})) return false;
  try { fs.rmSync(file, {force: true}); return true; } catch { /* 아래에서 덮어 무력화한다 */ }
  try { fs.writeFileSync(file, JSON.stringify({revoked: true}), {mode: 0o600}); return true; } catch { /* 비우기를 해 본다 */ }
  try { fs.truncateSync(file, 0); return true; } catch { return false; }
}
const headerOf = (response, name) => { try { const v = response?.headers?.get?.(name); return typeof v === 'string' ? v : null; } catch { return null; } };
const validEtag = v => typeof v === 'string' && v.length >= 2 && v.length <= 256 && !CONTROL.test(v) && v.isWellFormed();

/* 답 몸통을 308KB까지만 읽는다. 넘으면 끝까지 읽지 않고 흐름을 취소한다. 여러 바이트 글자가 조각 사이에 갈려도 다 모은 뒤 한 번에 푼다 */
async function readLimited(response) {
  const body = response && response.body;
  const declared = Number(headerOf(response, 'content-length'));
  if (Number.isFinite(declared) && declared > MAX_BYTES) { try { await body?.cancel?.(); } catch { /* 버린다 */ } throw new Error('SIZE'); }
  if (!body) {
    const t = typeof response?.text === 'function' ? String(await response.text()) : '';
    if (Buffer.byteLength(t, 'utf8') > MAX_BYTES) throw new Error('SIZE');
    return t;
  }
  const chunks = []; let size = 0;
  if (typeof body.getReader === 'function') {
    const reader = body.getReader();
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        const b = Buffer.from(value); size += b.length;
        if (size > MAX_BYTES) { try { await reader.cancel(); } catch { /* 버린다 */ } throw new Error('SIZE'); }
        chunks.push(b);
      }
    } finally { try { reader.releaseLock(); } catch { /* 이미 풀림 */ } }
  } else {
    for await (const chunk of body) { const b = Buffer.from(chunk); size += b.length; if (size > MAX_BYTES) throw new Error('SIZE'); chunks.push(b); }
  }
  return Buffer.concat(chunks).toString('utf8');
}

/*
 * current(): 지금 로그인 {id, generation} 또는 null(solio-books.cjs와 같은 꼴).
 * onUpdated(member): 뒤에서 읽은 결과로 상태나 판이 바뀌었을 때. onAuthRevoked(member, 'LOGIN' | 'ENTITLEMENT_REQUIRED'): 지정 철회를 받았을 때.
 */
function createDesignCatalog({userData, current, getAccessToken, fetcher = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null, baseUrl = BASE_URL,
  timeoutMs = TIMEOUT_MS, now = Date.now, ttlMs = TTL_MS, cooldownMs = COOLDOWN_MS, onUpdated = null, onAuthRevoked = null} = {}) {
  const base = String(baseUrl || BASE_URL).replace(/\/+$/, '');
  let S = null, epoch = 0;
  // 철회 세대: 지정 철회(401 · 403)와 로그아웃 · 세션 전환마다 하나씩 오른다. 요청을 시작할 때의 값과 다르면 그 요청의 성공 답은 버린다(refresh · background · verify 공통)
  let revokeEpoch = 0;
  // LOGIN 철회 기록은 계정을 바꿔도 남고, 다른 세대로 다시 로그인하면 풀린다
  const revoked = new Map();
  // 이용권 철회(ENTITLEMENT_REQUIRED)는 따로 둔다. 뒤이은 401 · 로그아웃 · 다시 로그인이 지우지 못하고 서버의 정상 허용 답만 푼다. 디스크의 철회 표시 파일과 함께 간다
  const entitlementRevoked = new Set();
  // 회원별 디스크 쓰기 줄(GA7): 캐시 저장 · 철회 표시 · 캐시 지우기를 한 줄로 세워, 저장을 기다리던 앞선 200이 뒤이은 철회의 표시와 지우기를 덮지 못하게 한다
  const diskQueues = new Map();
  const onDisk = (member, work) => {
    const p = (diskQueues.get(member) || Promise.resolve()).then(work);
    const tail = p.catch(() => {});
    diskQueues.set(member, tail);
    void tail.then(() => { if (diskQueues.get(member) === tail) diskQueues.delete(member); });
    return p;
  };
  const revokedCode = member => (entitlementRevoked.has(member) ? 'ENTITLEMENT_REQUIRED' : revoked.get(member)?.code ?? null);
  const who = () => {
    let w = null;
    try { w = typeof current === 'function' ? current() : null; } catch { w = null; }
    return w && typeof w.id === 'string' && MEMBER.test(w.id) && !['.', '..'].includes(w.id) ? w : null;
  };
  const sameWho = w => { const n = who(); return !!n && !!w && n.id === w.id && n.generation === w.generation; };
  /* 지금 로그인에 맞춘 상태. 로그아웃 · 계정 전환 · 다시 로그인이면 메모리와 진행 중인 요청을 버리고 그 회원의 캐시 파일부터 다시 읽는다 */
  function sync() {
    const w = who();
    if (!w) { if (S) { S = null; epoch++; revokeEpoch++; } return null; }
    if (S && S.member === w.id && S.generation === w.generation) return S;
    epoch++; revokeEpoch++;
    S = {member: w.id, generation: w.generation, epoch, state: 'fallback', templates: [], etag: null, accessMode: null, catalogRevision: null, fetchedAt: 0, disk: false,
      inflight: null, lastBackground: -Infinity, lastManual: -Infinity, revokeEpoch, fetchSeq: 0, appliedSeq: 0};
    // 앱을 다시 열어도 디스크의 이용권 철회 표시는 남는다
    if (revokedOnDisk(userData, w.id)) entitlementRevoked.add(w.id);
    const r = revoked.get(w.id);
    if (r && r.code === 'LOGIN' && r.generation !== w.generation) revoked.delete(w.id);
    if (!revoked.has(w.id) && !entitlementRevoked.has(w.id)) {
      const disk = readCache(userData, w.id);
      if (disk) Object.assign(S, {state: 'cached', templates: disk.templates, etag: disk.etag, accessMode: disk.accessMode, catalogRevision: disk.catalogRevision, fetchedAt: disk.fetchedAt, disk: true});
    }
    return S;
  }
  const mine = (s, member) => !!s && s.member === member;
  const fresh = s => !!S && S === s && s.epoch === epoch;
  async function token(s) {
    if (typeof fetcher !== 'function' || typeof getAccessToken !== 'function') return {code: 'NETWORK'};
    const before = who();
    if (!before || before.id !== s.member || before.generation !== s.generation) return {code: 'ACCOUNT_CHANGED'};
    let value;
    try { value = await getAccessToken(); } catch (error) { return {code: error?.retryable === true ? 'NETWORK' : 'LOGIN'}; }
    if (typeof value !== 'string' || !value || value.length > MAX_TOKEN || /\s/.test(value)) return {code: 'LOGIN'};
    if (!sameWho(before) || !fresh(s)) return {code: 'ACCOUNT_CHANGED'};
    return {token: value, who: before};
  }
  /* 지정 철회. 이용권 철회는 표시 파일을 먼저 남기고(지우기가 EPERM으로 실패해도 재시작 뒤 옛 캐시를 읽지 않게) 캐시를 지운다.
     onAuthRevoked에는 철회한 세션의 세대와 시각을 함께 넘겨, 그사이 새 세션으로 맡긴 업무를 건드리지 않게 한다 */
  async function revoke(s, code) {
    revokeEpoch++; s.revokeEpoch = revokeEpoch;
    const at = now();
    Object.assign(s, {state: 'fallback', templates: [], etag: null, accessMode: null, catalogRevision: null, fetchedAt: 0, disk: false});
    if (code === 'ENTITLEMENT_REQUIRED') entitlementRevoked.add(s.member);
    if (code === 'LOGIN') revoked.set(s.member, {code, generation: s.generation});
    // 철회 알림은 디스크 정리를 기다리지 않고 같은 틱에 시작한다(GA1 · GA3). 앞선 200의 캐시 저장이 늦어도 대기 업무 철회가 미뤄지지 않는다
    const jobs = (async () => {
      if (typeof onAuthRevoked === 'function') await onAuthRevoked(s.member, code, {generation: s.generation, at});
    })().catch(() => { /* 실행 직전 확인이 다시 막는다 */ });
    // 디스크는 줄을 서서 앞선 저장이 끝난 뒤에 표시를 남기고 캐시를 지운다(앞선 저장은 철회 세대를 다시 보고 쓰지 않는다)
    const disk = onDisk(s.member, () => {
      if (code === 'ENTITLEMENT_REQUIRED' && entitlementRevoked.has(s.member)) writeMarker(userData, s.member, at);
      removeCache(userData, s.member);
    }).catch(() => {});
    await Promise.all([jobs, disk]);
  }
  /* 서버의 정상 허용 답(200 · 보낸 ETag의 304)을 받았을 때만 철회를 푼다. 표시 지우기는 디스크 줄에서 하고, 그사이 철회가 다시 오면 지우지 않는다 */
  function grant(s, revokedSince) {
    revoked.delete(s.member);
    entitlementRevoked.delete(s.member);
    return onDisk(s.member, () => {
      if (revokedSince() || entitlementRevoked.has(s.member)) return;
      if (revokedOnDisk(userData, s.member)) removeMarker(userData, s.member);
    }).catch(() => {});
  }
  /* 서버에 한 번 묻는다. {ok:true} 또는 {ok:false, code: NETWORK | INVALID | LOGIN | ENTITLEMENT_REQUIRED | ACCOUNT_CHANGED} */
  async function fetchOnce(s) {
    // 시작할 때의 철회 세대와 요청 순번. 앞선 요청의 늦은 성공이 이미 처리한 철회를 되돌리거나 더 새 답을 덮지 못하게 한다
    const startRevokeEpoch = revokeEpoch, startSeq = ++s.fetchSeq;
    const revokedSince = () => revokeEpoch !== startRevokeEpoch;
    const discarded = () => ({ok: false, code: revokedCode(s.member) || 'LOGIN'});
    const t = await token(s);
    if (!t.token) return {ok: false, code: t.code};
    const sentEtag = s.etag;
    let response, raw = null;
    try {
      response = await fetcher(base + CATALOG_PATH, {method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs),
        headers: {Accept: 'application/json', Authorization: 'Bearer ' + t.token, ...(sentEtag ? {'If-None-Match': sentEtag} : {})}});
      if (response?.status !== 304) raw = await readLimited(response);
    } catch { return fresh(s) && sameWho(t.who) ? {ok: false, code: 'NETWORK'} : {ok: false, code: 'ACCOUNT_CHANGED'}; }
    // 답을 기다리는 사이 계정이 바뀌었으면 앞 계정의 답을 쓰지도 남기지도 않는다
    if (!fresh(s) || !sameWho(t.who)) return {ok: false, code: 'ACCOUNT_CHANGED'};
    const status = response?.status;
    if (status === 304) {
      if (!sentEtag) return {ok: false, code: 'NETWORK'};
      if (revokedSince()) return discarded();
      if (startSeq < s.appliedSeq) return {ok: true}; // 더 늦게 시작한 요청의 답이 이미 들었다
      s.appliedSeq = startSeq;
      Object.assign(s, {state: 'live', fetchedAt: now()});
      return await accepted(s, revokedSince, discarded);
    }
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (status === 200) {
      const got = cleanCatalog(data);
      // 검증에 실패한 답은 live로 올리지 않고 앞의 캐시 · ETag · 상태를 그대로 둔다
      if (!got) return {ok: false, code: 'INVALID'};
      // 기다리는 사이 철회 · 세션 전환이 있었으면 live로 올리지도, 캐시와 철회 표시를 건드리지도 않는다
      if (revokedSince()) return discarded();
      if (startSeq < s.appliedSeq) return {ok: true};
      s.appliedSeq = startSeq;
      const etag = headerOf(response, 'etag');
      Object.assign(s, {state: 'live', templates: got.templates, accessMode: got.accessMode, catalogRevision: got.catalogRevision, etag: validEtag(etag) ? etag : null, fetchedAt: now()});
      return await accepted(s, revokedSince, discarded);
    }
    const code = plain(data?.error) && typeof data.error.code === 'string' ? data.error.code : '';
    const kind = REVOKE.get(status + ' ' + code);
    if (kind) { s.appliedSeq = Math.max(s.appliedSeq, startSeq); await revoke(s, kind); return {ok: false, code: kind}; }
    return {ok: false, code: 'NETWORK'};
  }
  /* 허용 답을 적용한 뒤: 철회를 풀고 캐시를 남긴다. 기다리는 사이 철회 · 세션 전환이 있었으면 성공으로 돌려주지 않는다(GA7) */
  async function accepted(s, revokedSince, discarded) {
    await grant(s, revokedSince);
    await persist(s, revokedSince);
    return revokedSince() || entitlementRevoked.has(s.member) ? discarded() : {ok: true};
  }
  /* 캐시 저장. 디스크 줄에서 차례가 오면 쓰기 직전과 이름 바꾸기 직전에 철회 세대를 다시 보고, 바뀌었으면 쓰지 않는다 */
  function persist(s, revokedSince = () => false) {
    const still = () => !revokedSince() && !entitlementRevoked.has(s.member);
    return onDisk(s.member, async () => {
      if (!still()) return;
      try {
        await writeCache(userData, s.member, {v: 1, etag: s.etag, accessMode: s.accessMode, catalogRevision: s.catalogRevision, fetchedAt: s.fetchedAt, templates: s.templates},
          () => still() && fresh(s) && sameWho({id: s.member, generation: s.generation}));
        if (fresh(s) && still()) s.disk = true;
      } catch { if (fresh(s)) s.disk = false; }
    }).catch(() => {});
  }
  /* 같은 회원의 뒤 읽기 · 손으로 새로 읽기는 하나로 모은다 */
  function shared(s) {
    if (s.inflight) return s.inflight;
    const p = fetchOnce(s).finally(() => { if (s.inflight === p) s.inflight = null; });
    s.inflight = p;
    return p;
  }
  const signature = s => s.state + '|' + s.catalogRevision + '|' + s.etag + '|' + s.templates.map(t => t.id).join(',');

  /* 화면에 쓸 카탈로그. 로그인한 그 회원이 아니면 내장 6종만이다(templates: 서버 항목만) */
  function view(member) {
    const s = sync();
    if (!mine(s, member)) return {state: 'fallback', templates: [], accessMode: null, catalogRevision: null};
    return {state: s.state, templates: s.templates, accessMode: s.accessMode, catalogRevision: s.catalogRevision};
  }
  /* 방을 열 때 등(7.2절). 30초 쉼을 지킨 위에서 fallback은 늘, cached와 live는 캐시에 없는 서버 번호(missingIds)가 있거나 받아 둔 지 6시간이 지났을 때만 뒤에서 읽는다 */
  function background(member, {missingIds = []} = {}) {
    const s = sync();
    if (!mine(s, member)) return false;
    const t = now(), rested = t - s.lastBackground >= cooldownMs;
    const have = new Set(s.templates.map(x => x.id));
    const missing = (Array.isArray(missingIds) ? missingIds : []).some(id => typeof id === 'string' && !have.has(id));
    const want = rested && (s.state === 'fallback' || missing || t - s.fetchedAt >= ttlMs);
    if (!want) return false;
    s.lastBackground = t;
    const before = signature(s);
    void shared(s).then(() => {
      if (fresh(s) && signature(s) !== before && typeof onUpdated === 'function') { try { onUpdated(s.member); } catch { /* 화면은 다음 읽기에 따라온다 */ } }
    }, () => {});
    return true;
  }
  /* 「최신 템플릿 불러오기」: 30초에 한 번까지 바로 읽는다 */
  async function refresh(member) {
    const s = sync();
    if (!mine(s, member)) return {ok: true, catalogState: 'fallback'};
    const t = now();
    if (t - s.lastManual < cooldownMs) return {ok: true, catalogState: s.state, cooldown: true};
    s.lastManual = t;
    await shared(s);
    return {ok: true, catalogState: fresh(s) ? s.state : 'fallback'};
  }
  /* 서버 템플릿이 든 생성 직전. 이번 세션에 이용권 확인(accessMode 'entitlement')을 받은 live 캐시가 6시간 안이면 그대로 쓰고,
     그 밖(미확인 · 'open' · 캐시 없음 · 철회 이력)은 TTL과 상관없이 서버 조건부 확인을 한 번 거쳐야 한다 */
  async function verifyServerTemplateAccess(member) {
    const s = sync();
    if (!mine(s, member)) return {ok: false, code: 'LOGIN'};
    if (s.state === 'live' && s.accessMode === 'entitlement' && s.disk && !revokedCode(member) && now() - s.fetchedAt < ttlMs) return {ok: true};
    const startRevokeEpoch = revokeEpoch;
    const r = await fetchOnce(s);
    // 기다리는 사이 철회 · 세션 전환이 있었으면 앞선 성공 답으로 승인하지 않는다(GA7)
    if (r.ok && (revokeEpoch !== startRevokeEpoch || entitlementRevoked.has(member))) return {ok: false, code: entitlementRevoked.has(member) ? 'ENTITLEMENT_REQUIRED' : (revokedCode(member) || 'LOGIN')};
    if (r.ok && fresh(s)) return {ok: true};
    if (r.code === 'ENTITLEMENT_REQUIRED') return {ok: false, code: 'ENTITLEMENT_REQUIRED'};
    if (r.code === 'LOGIN' || r.code === 'ACCOUNT_CHANGED' || !fresh(s)) return {ok: false, code: 'LOGIN'};
    return {ok: false, code: 'CATALOG_OFFLINE'};
  }
  /* 로그인이 바뀌었다는 본체 알림. 다음 읽기를 기다리지 않고 바로 비운다 */
  function accountChanged() { sync(); }
  /* 기능이 쓰는 회원 묶음 */
  const forMember = member => Object.freeze({
    view: () => view(member), background: opts => background(member, opts), refresh: () => refresh(member), verify: () => verifyServerTemplateAccess(member)});
  return {view, background, refresh, verifyServerTemplateAccess, accountChanged, forMember, revokedOf: member => revokedCode(member)};
}

module.exports = {createDesignCatalog, cleanTemplate, cleanBlueprint, cleanCatalog, sortTemplates, builtinsFor, isServerTemplateId, readCache,
  BUILTIN_DESIGN_TEMPLATES, BUILTIN_IDS, LEGACY_PRESET_TO_BUILTIN, PACK_TO_BUILTIN, TPL_ID, BUILTIN_PREFIX, SITE_TYPES, CATALOG_PATH, CACHE_FILE, BASE_URL,
  MAX_BYTES, ITEM_BYTES, TIMEOUT_MS, TTL_MS, COOLDOWN_MS, REVOKE, REVOKED_FILE};
