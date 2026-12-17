'use strict';
/*
 * 솔리오 디자인실 참고 디자인(설계 2.2 (3), 2026-12-08).
 * - 원천 셋: 내장 프리셋 4종, 회원이 넣은 공개 HTTPS 주소(최대 10개, office-page-fetch SSRF 방어), 로컬 트렌드 보관함(읽기 전용).
 * - 보관함: ~/Documents/SYNK-보관함/디자인수집/<YYYY-MM-DD>/판.json · 실측.json 중 최신 날. 링크는 따라가지 않고 절대 경로는 화면에 싣지 않는다.
 * - recommendReferencesForCanon: 정본의 업종 · 분위기 · 시각 낱말 · 피할 느낌 · 고객과 참고의 태그 · 바탕 · 배치를 견줘 점수와 까닭을 낸다.
 * - 저장: SolioDesign/<subjectHash>/refs/list.json(고른 참고 최대 4개, 직접 주소 최대 10개)
 */
const fsSync = require('./write-guard.cjs').fs;
const fs = require('./write-guard.cjs').fsp;
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const C = require('./solio-design-common.cjs');
const {redactContactNumbers} = require('./bizplan-profile-schema.cjs');

const MAX_SELECTED = 4;
const MAX_URLS = 10;
const MAX_TRENDS = 12;
const MAX_URL_LEN = 512;
const MAX_LABEL_LEN = 60;
const MAX_TREND_JSON_BYTES = 4 * 1024 * 1024;
const MISSING = Symbol('missing');
const READ_NOFOLLOW_FLAGS = fsSync.constants.O_RDONLY | (fsSync.constants.O_NOFOLLOW || 0);
const BLOCKED_SIGNAL_CODES = new Set(['URL_BLOCKED', 'UNSAFE_URL', 'SSRF', 'SECRET_DETECTED']);
const PRESETS = Object.freeze([
  Object.freeze({id: 'dark_tech', kind: 'preset', label: '차분한 검정 제품형', background: 'dark', layout: '제품 화면을 크게 보이는 넓은 여백 배치',
    colors: ['#0E0F12', '#F3F4F6', '#4F8CFF', '#9AA3B2'], tags: ['테크', 'IT', '소프트웨어', 'SaaS', '앱', '플랫폼', '개발', 'AI', '데이터', '제품', '미니멀', '어두운', '정밀', '전문']}),
  Object.freeze({id: 'editorial_saas', kind: 'preset', label: '밝은 에디토리얼 서비스형', background: 'light', layout: '큰 제목과 읽기 좋은 단락 중심의 에디토리얼 배치',
    colors: ['#FFFFFF', '#14161A', '#1A4FD6', '#E9EDF5'], tags: ['서비스', '교육', '컨설팅', '금융', '의료', '전문', '신뢰', '깔끔', '밝은', '정보', 'B2B', '기업']}),
  Object.freeze({id: 'modern_studio', kind: 'preset', label: '대담한 스튜디오 브랜드형', background: 'light', layout: '큰 글자와 강한 색면을 쓰는 비대칭 배치',
    colors: ['#F5F1E8', '#111111', '#FF5A1F', '#2B2B2B'], tags: ['패션', '디자인', '스튜디오', '에이전시', '브랜드', '뷰티', '대담', '젊은', '트렌디', '개성', '크리에이티브', '공연']}),
  Object.freeze({id: 'warm_craft', kind: 'preset', label: '따뜻한 생활 공방형', background: 'light', layout: '사진과 손글씨 느낌의 따뜻한 카드 배치',
    colors: ['#F7F3EC', '#3B2F26', '#B8643A', '#7E8B5A'], tags: ['카페', '음식', '베이커리', '공방', '수공예', '생활', '농산물', '로컬', '따뜻한', '편안한', '자연', '가족', '동네']}),
]);
const PRESET_IDS = Object.freeze(PRESETS.map(p => p.id));
const fail = code => Object.assign(new Error(code), {code});
const refId = (prefix, text) => `${prefix}-${createHash('sha256').update(String(text)).digest('hex').slice(0, 12)}`;
/* GE5 · GG8: 비밀 꼴 쿼리 키. author/authority 같은 일반 단어는 오탐하지 않고 auth 토큰 경계만 잡는다 */
const SECRET_QUERY_KEYS = new Set(['token', 'key', 'secret', 'auth', 'oauth', 'password', 'session', 'sig', 'cookie', 'access_token', 'api_key', 'apikey', 'code', 'credential']);
const SECRET_QUERY_PART = /token|secret|passw|session|cookie|credential|api[_-]?key|signature|(?:^|[_.-])(?:auth|oauth\d*)(?:$|[_.-])|(?:^|[_.-])auth[_-]?(?:key|code|sig|id|user|header|cred|bearer|basic)(?:$|[_.-])/i;
const SECRET_CAMEL_AUTH = /(?:^|[^A-Za-z])auth(?=[A-Z0-9])|(?<=[a-z])Auth(?=$|[^a-z])/;
function hasSecretQuery(u) {
  for (const [k, v] of u.searchParams) {
    const key = k.toLowerCase();
    if (SECRET_QUERY_KEYS.has(key) || SECRET_QUERY_PART.test(key) || SECRET_CAMEL_AUTH.test(k) || C.hasSecret(v) || C.hasSecret(k + '=' + v)) return true;
  }
  return false;
}
/* GH1 · GA16 · GA48 · GI4: 실제 사설 파일 경로와 개인식별자만 차단하고 공개 디자인 경로(/gallery/UI%2FUX, /users/designer/projects, /assets/hero@2x.png)와 ?mobile=true 옵션은 허용한다 */
const URL_ASSET_AT = /@(?:\d+(?:\.\d+)?x)(?:\.[a-z0-9]{2,5})?$/i;
const URL_EMAIL_SEG = /[^\s@<>()[\]{}"':;,|/\\=]+@(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+[a-z]{2,24}(?![a-z0-9])/giu;
const ASSET_TLDS = new Set(['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'avif', 'ico', 'bmp', 'css', 'js', 'mjs', 'cjs', 'map', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp4', 'webm', 'mp3', 'wav', 'json', 'xml', 'html', 'htm']);
const URL_LOCAL_PATH_CS = /(?:^|\/)Users\/[^/]+\/[^/]+/;
const URL_LOCAL_PATH = /(?:file:|(?:^|\/)[a-z]:[\\/]|\\|(?:^|\/)(?:users|home)\/[^/]+\/(?:(?:desktop|documents|downloads|appdata|library|onedrive|pictures|videos|music|\.[^/]+)(?:\/|$)|[^/]+(?:\/[^/]+)*\.(?:pdf|docx?|hwpx?|xlsx?|pptx?|csv|env|pem|key|sqlite|db|log)(?:$|[?#]))|(?:^|\/)(?:users|home|root|etc|var|private|volumes|library|cygdrive)\/[^/]+\.(?:pdf|docx?|hwpx?|xlsx?|pptx?|csv|env|pem|key|sqlite|db|log)(?:$|[?#])|(?:^|\/)(?:etc|private\/var|var\/folders|volumes|library\/application support|cygdrive\/[a-z])\/[^/]+)/i;
const STRICT_PII_KEY = /(?:^|[_.-])(?:rrn|ssn|iban)(?:$|[_.-])|주민|계좌/i;
const PHONE_QUERY_KEY = /(?:^|[_.-])(?:phone|tel|mobile|cell|account)(?:$|[_.-])|전화|연락처/i;
const EMAIL_QUERY_KEY = /(?:^|[_.-])e-?mail(?:$|[_.-])|이메일/i;
const PHONE_QUERY_VAL = /(?:\d{2,4}[-.\s]+\d{3,4})|(?:\d[\d\s().-]{5,}\d)/;
const hasPiiText = s => typeof s === 'string' && !!s && C.scrub(s.replaceAll('[가림]', ' ')).includes('[가림]');
const safeDecode = s => { let cur = String(s || ''); for (let n = 0; n < 2 && /%[0-9a-f]{2}/i.test(cur); n++) { try { cur = decodeURIComponent(cur); } catch { break; } } return cur; };
function hasUrlEmail(seg) {
  if (!seg.includes('@') || URL_ASSET_AT.test(seg)) return false;
  for (const m of seg.matchAll(URL_EMAIL_SEG)) {
    const tld = m[0].slice(m[0].lastIndexOf('.') + 1).toLowerCase();
    if (!ASSET_TLDS.has(tld)) return true;
  }
  return false;
}
function hasUrlPii(u) {
  if (/%5c/i.test(u.pathname)) return true;
  const fullPath = safeDecode(u.pathname).replaceAll('[가림]', ' ');
  if (URL_LOCAL_PATH_CS.test(fullPath) || URL_LOCAL_PATH.test(fullPath) || redactContactNumbers(fullPath).includes('[가림]')) return true;
  for (const rawSeg of u.pathname.split('/').filter(Boolean)) {
    const seg = safeDecode(rawSeg).replaceAll('[가림]', ' ');
    if (hasUrlEmail(seg) || URL_LOCAL_PATH_CS.test(seg) || URL_LOCAL_PATH.test(seg) || redactContactNumbers(seg).includes('[가림]')) return true;
  }
  for (const [k, v] of u.searchParams) {
    const dk = safeDecode(k), dv = safeDecode(v);
    const kNorm = dk.replace(/([a-z])([A-Z])/g, '$1_$2');
    if (hasPiiText(dk) || hasPiiText(dv)) return true;
    if (STRICT_PII_KEY.test(kNorm) && dv.trim()) return true;
    if (PHONE_QUERY_KEY.test(kNorm) && PHONE_QUERY_VAL.test(dv)) return true;
    if (EMAIL_QUERY_KEY.test(kNorm) && dv.includes('@')) return true;
  }
  return false;
}
/* 소문자 #rrggbb로. 아니면 null */
function normHex(v) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(v ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return '#' + h.toLowerCase();
}
/* GH6 · GA17 · GA49: 가장 긴 색 이름을 단일 패스로 먼저 소비해 '주황색'이 '황색'(노랑)으로 중복 해석되지 않게 한다 */
const COLOR_TOKENS = [
  ['순백색', '#ffffff'], ['하얀색', '#ffffff'], ['화이트', '#ffffff'], ['흰색', '#ffffff'], ['하양', '#ffffff'], ['순백', '#ffffff'], ['백색', '#ffffff'], ['white', '#ffffff'],
  ['검정색', '#000000'], ['검은색', '#000000'], ['까만색', '#000000'], ['검정', '#000000'], ['까망', '#000000'], ['흑색', '#000000'], ['블랙', '#000000'], ['black', '#000000'],
  ['빨간색', '#ff0000'], ['빨강', '#ff0000'], ['적색', '#ff0000'], ['레드', '#ff0000'], ['red', '#ff0000'],
  ['파란색', '#0000ff'], ['파랑', '#0000ff'], ['청색', '#0000ff'], ['블루', '#0000ff'], ['blue', '#0000ff'],
  ['초록색', '#008000'], ['초록', '#008000'], ['녹색', '#008000'], ['그린', '#008000'], ['green', '#008000'],
  ['바이올렛', '#800080'], ['보라색', '#800080'], ['자주색', '#800080'], ['보라', '#800080'], ['퍼플', '#800080'], ['purple', '#800080'], ['violet', '#800080'],
  ['주황색', '#ffa500'], ['오렌지', '#ffa500'], ['주황', '#ffa500'], ['orange', '#ffa500'],
  ['노란색', '#ffff00'], ['옐로우', '#ffff00'], ['노랑', '#ffff00'], ['옐로', '#ffff00'], ['황색', '#ffff00'], ['yellow', '#ffff00'],
  ['분홍색', '#ffc0cb'], ['분홍', '#ffc0cb'], ['핑크', '#ffc0cb'], ['pink', '#ffc0cb'],
  ['그레이', '#808080'], ['회색', '#808080'], ['gray', '#808080'], ['grey', '#808080'],
  ['아이보리', '#f5f5dc'], ['베이지', '#f5f5dc'], ['크림색', '#f5f5dc'], ['크림', '#f5f5dc'], ['beige', '#f5f5dc'], ['cream', '#f5f5dc'], ['ivory', '#f5f5dc'],
  ['브라운', '#8b4513'], ['갈색', '#8b4513'], ['brown', '#8b4513'],
  ['네이비', '#000080'], ['남색', '#000080'], ['navy', '#000080'],
];
const COLOR_HEX_MAP = new Map(COLOR_TOKENS);
const COLOR_NAME_RE = new RegExp([...COLOR_TOKENS].map(([w]) => w).sort((a, b) => b.length - a.length).map(w => (/^[a-z]+$/i.test(w) ? `(?<![a-z0-9])${w}(?![a-z0-9])` : w)).join('|'), 'gi');
/* r7 GI6 · r8 GA20: 6자리 영문 일반 단어(decade · facade 등)를 제외한 6자리 단독 HEX(FFFFFF · aabbcc · AaBbCc)를 인식한다 */
const HEX_ENGLISH_WORDS = new Set(['accede', 'baffed', 'beaded', 'bedded', 'beefed', 'cabbed', 'dabbed', 'deaded', 'decade', 'deface', 'efface', 'facade']);
/* GE10 · GH6 · GA17: 피할 색 글에서 HEX와 한국어 · 영문 색 이름을 겹침 없이 모은다 */
function hexesIn(text) {
  const src = Array.isArray(text) ? text.join(' ') : String(text ?? '');
  const out = new Set();
  for (const m of src.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi)) out.add(normHex(m[1]));
  for (const m of src.matchAll(/(?<![0-9a-z#])([0-9a-f]{6})(?![0-9a-z])/gi)) {
    if (!HEX_ENGLISH_WORDS.has(m[1].toLowerCase())) out.add(normHex(m[1]));
  }
  for (const m of src.matchAll(COLOR_NAME_RE)) { const hex = COLOR_HEX_MAP.get(m[0].toLowerCase()); if (hex) out.add(hex); }
  return [...out].filter(Boolean);
}
/* GE8 · GH2: 비밀값이면 비우고, 원문에서 개인 식별자를 먼저 가린 뒤 길이를 제한한다 */
const safeText = (v, n) => { const raw = typeof v === 'string' ? v : String(v ?? ''); return !raw.trim() || C.hasSecret(raw) ? '' : C.clean(C.scrub(raw), n); };
/* GI6: 프리셋 태그의 한 글자 한국어/CJK 도메인 토큰('앱', '웹', '뷰' 등)을 허용하되 조사 · 잡음은 걸러낸다 */
const SINGLE_DOMAIN_KO = new Set([...PRESETS.flatMap(p => p.tags).map(t => t.toLowerCase()).filter(t => [...t].length === 1), '앱', '웹', '뷰']);
const SINGLE_NOISE_KO = new Set(['은', '는', '이', '가', '을', '를', '의', '에', '로', '와', '과', '도', '만', '및', '등', '수', '것', '더', '잘', '안', '못', '그', '저', '한', '두', '세', '중', '내', '외', '전', '후', '위', '큰', '새']);
const SINGLE_CJK = /^[\uAC00-\uD7A3\u4E00-\u9FFF]$/;
const isSingleToken = w => [...w].length === 1;
/* I2: 정본 입력에서 자주 쓰이는 범용 서술 단어는 후보 추천/회피 매칭 불용어로 제외한다 */
const STOPWORDS_KO = new Set([
  '느낌', '느낌의', '느낌이', '느낌은', '느낌을', '느낌으로',
  '분위기', '분위기의', '분위기가', '분위기는', '분위기를',
  '스타일', '스타일의', '스타일이', '스타일은', '스타일을',
  '배치', '배치의', '배치가', '배치는', '배치를',
  '화면', '화면의', '화면이', '화면은', '화면을',
  '디자인', '디자인의', '디자인이', '디자인은', '디자인을',
]);
const words = (text, {allowSingleTag = false, dropStopwords = false} = {}) => [...new Set(String(text || '').toLowerCase().split(/[\s,.;:/()\[\]·!?"'“”‘’\n]+/).map(w => w.trim()).filter(w => {
  if (dropStopwords && STOPWORDS_KO.has(w)) return false;
  const len = [...w].length;
  if (len >= 2) return true;
  if (len !== 1) return false;
  return SINGLE_DOMAIN_KO.has(w) || (allowSingleTag && SINGLE_CJK.test(w) && !SINGLE_NOISE_KO.has(w));
}))];
/* GG6: 경로 · 이메일 · 전화번호가 구분자로 쪼개져 사용자 이름이 새지 않도록 칸마다 먼저 C.scrub으로 가린 뒤 태그를 뽑는다 */
const scrubForTags = parts => words(parts.map(v => C.scrub(String(v || '')).replace(/\[가림\]/g, ' ')).join(' '));
/* GG9 · GI6: 영문/숫자 토큰은 단어 경계로만, 1글자 도메인 토큰은 정확한 태그/토큰 일치로만 매칭한다 */
const isAsciiToken = s => /^[\x00-\x7f]+$/.test(s);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asciiWordIn = (word, text) => new RegExp(`(?:^|[^a-z0-9])${escapeRe(word)}(?:$|[^a-z0-9])`, 'i').test(text);
/* GI5 · GI7: 영문 분위기 단어는 단어 경계로만 매칭해 'flight'가 'light'에 오탐되지 않게 한다 */
const DARK_STYLE_RE = /어두운|다크|검정|블랙|(?:^|[^a-z0-9])(?:dark|black|night|noir|obsidian)(?:$|[^a-z0-9])/i;
const LIGHT_STYLE_RE = /밝은|라이트|화이트|하얀|깨끗|(?:^|[^a-z0-9])(?:light|clean|white)(?:$|[^a-z0-9])/i;
function tokenMatchesTag(w, t) {
  if (w === t) return true;
  if (isSingleToken(w) || isSingleToken(t)) return false;
  if (isAsciiToken(w) && isAsciiToken(t)) return false;
  if (isAsciiToken(t)) return asciiWordIn(t, w);
  if (isAsciiToken(w)) return asciiWordIn(w, t);
  return t.includes(w) || w.includes(t);
}
/* I2: 한국어 매칭은 layout 설명문 전체 부분 문자열(hay.includes) 대신 tags와 제목 핵심 어휘(coreTerms) 중심으로 제한한다 */
function tokenMatchesCandidate(w, tags, hay, coreTokens, coreTerms) {
  if (isSingleToken(w)) return tags.includes(w) || (SINGLE_DOMAIN_KO.has(w) && coreTokens.has(w));
  if (coreTokens.has(w) || coreTerms.some(t => tokenMatchesTag(w, t))) return true;
  return isAsciiToken(w) ? asciiWordIn(w, hay) : false;
}

/* 정본과 참고 후보를 견준 점수(0~100)와 까닭 */
function recommendReferencesForCanon(canon, candidates = []) {
  const brief = canon || {};
  const pick = v => (Array.isArray(v) ? v.join(' ') : String(v ?? ''));
  // r7 GI5 · r8 GA19: 업종과 명시 시각 키워드('디자인' 등)는 불용어에서 제외하고 자유 서술 칸에만 불용어 필터를 적용한다
  const want = [...new Set([
    ...words([pick(brief.industry), pick(brief.visualKeywords)].join(' '), {allowSingleTag: true, dropStopwords: false}),
    ...words([pick(brief.brandMood), pick(brief.targetCustomers), pick(brief.products), pick(brief.oneLiner)].join(' '), {allowSingleTag: true, dropStopwords: true}),
  ])];
  const avoidText = pick(brief.avoidStyle) + ' ' + pick(brief.avoidColors);
  const avoid = words(avoidText, {allowSingleTag: true, dropStopwords: true});
  const avoidHex = new Set(hexesIn(brief.avoidColors));
  const moodText = pick(brief.brandMood) + ' ' + pick(brief.visualKeywords);
  const darkWanted = DARK_STYLE_RE.test(moodText);
  const lightWanted = LIGHT_STYLE_RE.test(moodText);
  const darkAvoided = DARK_STYLE_RE.test(avoidText);
  const lightAvoided = LIGHT_STYLE_RE.test(avoidText);
  const out = [];
  for (const c of Array.isArray(candidates) ? candidates : []) {
    if (!c?.id) continue;
    const tags = (Array.isArray(c.tags) ? c.tags : []).map(t => String(t).toLowerCase());
    const labelTokens = words(c.label, {dropStopwords: true});
    const coreTerms = [...new Set([...tags, ...labelTokens])];
    const coreTokens = new Set([...tags.flatMap(t => words(t)), ...labelTokens]);
    const hay = (tags.join(' ') + ' ' + String(c.label || '') + ' ' + String(c.layout || '')).toLowerCase();
    let score = 30;
    const reasons = [];
    const warnings = [];
    const hits = want.filter(w => tokenMatchesCandidate(w, tags, hay, coreTokens, coreTerms)).slice(0, 4);
    if (hits.length) { score += Math.min(45, hits.length * 15); reasons.push(`정본의 ${hits.slice(0, 3).join(', ')}과 결이 맞습니다.`); }
    if (darkWanted && c.background === 'dark') { score += 15; reasons.push('원하는 어두운 분위기와 바탕이 맞습니다.'); }
    if (lightWanted && c.background === 'light') { score += 10; reasons.push('원하는 밝은 분위기와 바탕이 맞습니다.'); }
    if (darkWanted && c.background === 'light') score -= 10;
    if (lightWanted && c.background === 'dark') score -= 10;
    const badColors = avoidHex.size ? [...new Set((Array.isArray(c.colors) ? c.colors : []).map(normHex).filter(h => h && avoidHex.has(h)))] : [];
    if (badColors.length) { score -= 25; warnings.push(`피하고 싶은 색 ${badColors.slice(0, 3).join(', ')}이 팔레트에 있어 낮췄습니다.`); }
    const clash = avoid.filter(w => tokenMatchesCandidate(w, tags, hay, coreTokens, coreTerms)).slice(0, 2);
    // GI5 · I1: avoidStyle/avoidColors의 단어 · 바탕 충돌도 warnings에 담아 autoPick에서 제외한다
    const bgClash = darkAvoided && c.background === 'dark' ? '어두운 바탕' : (lightAvoided && c.background === 'light' ? '밝은 바탕' : null);
    if (bgClash && !clash.length) clash.push(bgClash);
    if (clash.length) { score -= 30; warnings.push(`피하고 싶은 ${clash.join(', ')} 느낌이 있어 낮췄습니다.`); }
    const matched = hits.length > 0 || (darkWanted && c.background === 'dark') || (lightWanted && c.background === 'light');
    if (c.kind === 'trend') { score += 5; reasons.push('최근 수집한 트렌드입니다.'); }
    if (!reasons.length && !warnings.length) reasons.push('기본 결이 무난해 함께 견줘 볼 만합니다.');
    out.push({id: c.id, kind: c.kind, label: c.label, score: Math.max(0, Math.min(100, score)), reasons: [...warnings, ...reasons].slice(0, 3), warnings, matched});
  }
  return out.sort((a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)));
}

const inside = (base, target) => { const rel = path.relative(base, target); return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
const sameDev = (a, b) => (process.platform === 'win32'
  ? BigInt.asUintN(32, BigInt(a)) === BigInt.asUintN(32, BigInt(b))
  : BigInt(a) === BigInt(b));
const sameFileStat = (a, b) => !!a && !!b && BigInt(a.ino) === BigInt(b.ino) && sameDev(a.dev, b.dev);
/* 보관함을 믿을 기준 디렉터리. 기본 보관함(홈 아래)은 홈, 그 밖은 보관함의 부모 */
const defaultArchiveBase = archiveDir => { const home = path.resolve(os.homedir()); const dir = path.resolve(archiveDir); return inside(home, dir) && dir !== home ? home : path.dirname(dir); };
/*
 * GE9 · GG3: baseDir 자체와 target까지 모든 경로 조각이 링크 · 정션이 아니고 실제 경로가 기준 안인지 본다.
 * 통과하면 {st, realBase, realTarget}을, 아니면 null을 돌려준다.
 */
async function safeUnder(baseDir, target) {
  const base = path.resolve(baseDir);
  const abs = path.resolve(target);
  if (!inside(base, abs)) return null;
  const parts = path.relative(base, abs).split(path.sep).filter(Boolean);
  let cur = base, st = null;
  try {
    st = await fs.lstat(base, {bigint: true});
    if (!st.isDirectory() || st.isSymbolicLink()) return null;
    for (const part of parts) {
      cur = path.join(cur, part);
      st = await fs.lstat(cur, {bigint: true});
      if (st.isSymbolicLink()) return null;
    }
    const [realBase, realTarget] = await Promise.all([fs.realpath(base), fs.realpath(abs)]);
    if (!inside(realBase, realTarget)) return null;
    return {st, realBase, realTarget};
  } catch { return null; }
}
/* GG4: O_NOFOLLOW로 연 파일 디스크립터에서 dev · ino · realpath · 4MiB 상한을 검증하며 안전하게 JSON 배열을 읽는다 */
async function readTrendJsonArray(base, file) {
  const pre = await safeUnder(base, file);
  if (!pre || !pre.st.isFile() || pre.st.size > BigInt(MAX_TREND_JSON_BYTES)) return null;
  let fh;
  try { fh = await fs.open(file, READ_NOFOLLOW_FLAGS); } catch { return null; }
  try {
    const opened = await fh.stat({bigint: true});
    if (opened.isSymbolicLink() || !opened.isFile() || opened.size > BigInt(MAX_TREND_JSON_BYTES)) return null;
    const post = await fs.lstat(file, {bigint: true});
    if (post.isSymbolicLink() || !post.isFile() || !sameFileStat(pre.st, opened) || !sameFileStat(post, opened)) return null;
    const realPost = await fs.realpath(file);
    if (!inside(pre.realBase, realPost)) return null;
    const chunks = [];
    let total = 0, pos = 0;
    const chunkBuf = Buffer.allocUnsafe(65536);
    while (total <= MAX_TREND_JSON_BYTES) {
      const want = Math.min(chunkBuf.length, MAX_TREND_JSON_BYTES - total + 1);
      const {bytesRead} = await fh.read(chunkBuf, 0, want, pos);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > MAX_TREND_JSON_BYTES) return null;
      chunks.push(Buffer.from(chunkBuf.subarray(0, bytesRead)));
      pos += bytesRead;
    }
    // GI7: Windows 메모장 · PowerShell이 붙인 선행 UTF-8 BOM 한 개를 제거한 뒤 JSON 파싱
    const v = JSON.parse(Buffer.concat(chunks, total).toString('utf8').replace(/^\uFEFF/, ''));
    return Array.isArray(v) ? v : null;
  } catch { return null; }
  finally { await fh.close().catch(() => {}); }
}
/* GG5 · GG11 · GI6: https만, 자격증명(user:pass) 거부, #조각 제거, 저장용 기본 512자 상한(리디렉트 최종 주소 검증은 maxLen 분리) */
function safeRefUrl(raw, {maxLen = MAX_URL_LEN} = {}) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!/^https:\/\//i.test(trimmed) || trimmed.length > 2048 || C.hasSecret(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return '';
    if (hasSecretQuery(u) || hasUrlPii(u)) return '';
    u.hash = '';
    if (maxLen && u.href.length > maxLen) return '';
    return u.href;
  } catch { return ''; }
}
function safeHostname(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  try { return new URL(raw).hostname || ''; } catch { return ''; }
}
/* GI2 · GH1: 저장된 URL도 비밀 쿼리 · 비밀값 · 개인식별자를 거부한다 */
function isValidSavedUrl(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_URL_LEN || C.hasSecret(raw)) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password && !hasSecretQuery(u) && !hasUrlPii(u) && u.href.length <= MAX_URL_LEN;
  } catch { return false; }
}

/* 보관함의 최신 날 판.json · 실측.json을 읽기 전용으로. 절대 경로와 로컬 파일 이름은 싣지 않는다 */
async function readTrendArchive(archiveDir, {baseDir = null} = {}) {
  if (!archiveDir) return [];
  const base = baseDir ? path.resolve(baseDir) : defaultArchiveBase(archiveDir);
  try {
    const arch = await safeUnder(base, archiveDir);
    if (!arch || !arch.st.isDirectory()) return [];
    const days = (await fs.readdir(archiveDir)).filter(n => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort().reverse().slice(0, 14);
    for (const day of days) {
      const dir = path.join(archiveDir, day);
      const dst = await safeUnder(base, dir);
      if (!dst || !dst.st.isDirectory()) continue;
      const rows = await readTrendJsonArray(base, path.join(dir, '판.json'));
      if (!rows) continue;
      const measured = new Map((await readTrendJsonArray(base, path.join(dir, '실측.json')) || []).filter(m => m && typeof m === 'object' && m.id).map(m => [m.id, m]));
      const out = [];
      for (const r of rows) {
        if (!r || typeof r !== 'object' || !r.id) continue;
        const rawId = String(r.id);
        const rawTitle = String(r.title || r.id);
        const rawHow = String(r.take?.how || '');
        const rawSource = String(r.source || '');
        const factVals = name => (Array.isArray(r.facts) ? r.facts : [])
          .filter(f => f && typeof f === 'object' && f.label === name)
          .map(f => (Array.isArray(f.value) ? f.value.filter(x => typeof x === 'string').join(', ') : (typeof f.value === 'string' ? f.value : '')))
          .filter(Boolean);
        const rawFactTags = factVals('태그').join(', ');
        const rawFactIntro = factVals('소개').join(' ');
        const url = safeRefUrl(r.url);
        const m = measured.get(r.id);
        const bgColor = typeof m?.바탕 === 'string' ? m.바탕 : '';
        const hex = /#([0-9a-f]{6})/i.exec(bgColor)?.[0] || null;
        const background = hex ? ((parseInt(hex.slice(1, 3), 16) * 299 + parseInt(hex.slice(3, 5), 16) * 587 + parseInt(hex.slice(5, 7), 16) * 114) / 255000 < 0.5 ? 'dark' : 'light') : 'unknown';
        // GE8 · GH3 · GH7 · GA24: 원본 id · 제목 · URL · 설명 · 출처 · facts 원문의 비밀값을 먼저 차단하고, 원문을 가린 뒤 길이를 자른다
        if ([rawId, rawTitle, url, String(r.url || ''), rawHow, rawSource, rawFactTags, rawFactIntro].some(C.hasSecret)) continue;
        const scTitle = C.scrub(rawTitle), scHow = C.scrub(rawHow), scIntro = C.scrub(rawFactIntro), scTags = C.scrub(rawFactTags), scSource = C.scrub(rawSource);
        const cleanTitle = C.clean(scTitle, 80);
        const label = cleanTitle.replaceAll('[가림]', '').trim() ? cleanTitle : '수집한 트렌드';
        const layout = C.clean(scHow, 200) || C.clean(scIntro, 200);
        out.push({id: refId('trend', r.id), kind: 'trend', label, url, background, layout, colors: hex ? [hex.toUpperCase()] : [],
          tags: scrubForTags([scTitle, scTags, scHow, scIntro, scSource]).slice(0, 12), date: day});
        if (out.length >= MAX_TRENDS) break;
      }
      return out;
    }
    return [];
  } catch { return []; }
}

/* GE6: 고른 트렌드의 스냅샷(다음 날 새 수집본에 없어도 고른 것이 남는다) */
function pinOf(c) {
  if (!c || c.kind !== 'trend' || !/^trend-[0-9a-f]{12}$/.test(c.id)) return null;
  const pin = {id: c.id, kind: 'trend', label: safeText(c.label, 80) || '수집한 트렌드', url: safeRefUrl(c.url), background: ['dark', 'light'].includes(c.background) ? c.background : 'unknown',
    layout: safeText(c.layout, 200), colors: (Array.isArray(c.colors) ? c.colors : []).map(normHex).filter(Boolean).map(h => h.toUpperCase()).slice(0, 6),
    tags: (Array.isArray(c.tags) ? c.tags : []).map(t => safeText(t, 40)).filter(Boolean).slice(0, 12), date: /^\d{4}-\d{2}-\d{2}$/.test(c.date || '') ? c.date : '', pinned: true};
  return pin;
}

const isBlockedSignalError = e => !!e && (e.status === 'blocked' || BLOCKED_SIGNAL_CODES.has(e.code) || e.reason === 'SECRET_DETECTED');
const isBlockedSignalResult = r => C.plainObject(r) && (r.status === 'blocked' || r.blocked === true || BLOCKED_SIGNAL_CODES.has(r.code) || r.reason === 'SECRET_DETECTED');

function createDesignRefs({root, archiveDir = path.join(os.homedir(), 'Documents', 'SYNK-보관함', '디자인수집'), archiveBaseDir = null, fetchSignals = null, now = Date.now} = {}) {
  if (!root) throw new TypeError('root required');
  const dirOf = who => path.join(C.memberRoot(root, who.subjectHash), 'refs');
  const lockOf = who => path.join(dirOf(who), '.refs.lock');
  /* GG7 · GG13: ENOENT일 때만 빈 목록. 손상되거나 알 수 없는 판(v !== 1)은 CORRUPT로 멈춰 덮어쓰기를 막는다 */
  async function readList(who) {
    const file = path.join(dirOf(who), 'list.json');
    let v;
    try { v = await C.readJsonSafe(file, MISSING, {strict: true, checkParentsUpTo: root}); }
    catch (err) {
      if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
      throw fail('CORRUPT');
    }
    if (v === MISSING) return {v: 1, selected: [], urls: [], pinnedTrends: []};
    if (!C.plainObject(v) || v.v !== 1) throw fail('CORRUPT');
    if (v.urls !== undefined && !Array.isArray(v.urls)) throw fail('CORRUPT');
    if (v.selected !== undefined && !Array.isArray(v.selected)) throw fail('CORRUPT');
    if (v.pinnedTrends !== undefined && !Array.isArray(v.pinnedTrends)) throw fail('CORRUPT');
    // GI1 · GI2 · GH4 · GI3: 깨지거나 비밀/PII 포함 또는 상한 초과 urls · selected는 조용히 잘라 덮지 않고 CORRUPT로 멈춘다
    const rawUrls = v.urls || [];
    if (rawUrls.length > MAX_URLS || !rawUrls.every(u => C.plainObject(u) && /^url-[0-9a-f]{12}$/.test(u.id) && isValidSavedUrl(u.url))) throw fail('CORRUPT');
    const urls = rawUrls;
    const rawSelected = v.selected || [];
    if (rawSelected.length > MAX_SELECTED || !rawSelected.every(x => typeof x === 'string' && x.length > 0 && x.length <= 40)) throw fail('CORRUPT');
    const selected = rawSelected;
    const pinnedTrends = (v.pinnedTrends || []).map(p => (C.plainObject(p) ? pinOf({...p, kind: 'trend'}) : null)).filter(p => p && selected.includes(p.id)).slice(0, MAX_SELECTED);
    return {v: 1, selected, urls, pinnedTrends};
  }
  async function write(who, list, checkpoint) {
    if (!checkpoint()) throw fail('AUTH_CHANGED');
    C.assertNoSecret(list);
    await C.writeJson(path.join(dirOf(who), 'list.json'), list, root, {checkpoint});
  }
  const mutate = (who, checkpoint, work) => C.withFileLock(lockOf(who), async () => {
    const list = await readList(who);
    const result = await work(list);
    if (result?.ok === false) return result;
    await write(who, list, checkpoint);
    return result;
  }, {rootBoundary: root});
  /* GG6 · GG13: 잘못된 URL이 와도 예외로 터지지 않고, 태그를 쪼개기 전에 먼저 C.scrub으로 개인정보 · 경로를 가린다 */
  const urlCandidate = u => ({id: u.id, kind: 'url', label: u.label || safeHostname(u.url) || '', url: u.url, background: u.signals?.background || 'unknown',
    layout: u.signals?.layout || '', colors: Array.isArray(u.signals?.colors) ? u.signals.colors : [],
    tags: scrubForTags([u.label, u.signals?.title, u.signals?.description]).slice(0, 12)});
  const archiveBase = archiveBaseDir ? path.resolve(archiveBaseDir) : (archiveDir ? defaultArchiveBase(archiveDir) : null);
  const readTrends = () => readTrendArchive(archiveDir, {baseDir: archiveBase});
  /* 최신 트렌드에 없는 고른 트렌드는 스냅샷으로 남긴다 */
  const allOf = (list, trends) => {
    const pinned = (list.pinnedTrends || []).filter(p => !trends.some(t => t.id === p.id));
    return [...PRESETS.map(p => ({...p})), ...list.urls.map(urlCandidate), ...trends, ...pinned];
  };
  async function candidates(who) {
    const list = await readList(who);
    const trends = await readTrends();
    return {list, trends, all: allOf(list, trends)};
  }
  async function snapshot(who, {canonBrief = null} = {}) {
    const {list, trends, all} = await candidates(who);
    const own = list.urls.map(u => ({id: u.id, url: u.url, label: u.label, addedAt: u.addedAt, status: u.signals ? 'read' : u.status || 'saved'}));
    const recs = canonBrief ? recommendReferencesForCanon(canonBrief, all).slice(0, 6) : [];
    const visibleTrends = [...trends, ...(list.pinnedTrends || []).filter(p => !trends.some(t => t.id === p.id))];
    return {presets: PRESETS.map(p => ({id: p.id, packId: p.id, label: p.label, background: p.background, layout: p.layout, colors: [...p.colors]})),
      urls: own, own,
      trends: visibleTrends.map(t => ({id: t.id, label: t.label, url: t.url, background: t.background, date: t.date, ...(t.pinned ? {pinned: true} : {})})),
      // GG12: 복원된 pinnedTrends를 포함한 실제 표시 트렌드 기준으로 trendsEmpty를 계산한다
      trendsEmpty: !visibleTrends.length, selected: list.selected.filter(id => all.some(c => c.id === id)),
      recommendations: recs, recommended: recs, maxSelected: MAX_SELECTED, maxOwn: MAX_URLS};
  }
  async function select(who, {ids, isCurrent = () => true} = {}) {
    if (!Array.isArray(ids) || ids.length > MAX_SELECTED || !ids.every(x => typeof x === 'string' && x.length <= 40)) return {ok: false, code: 'VALUE'};
    const wanted = [...new Set(ids)];
    // GE7: 고를 수 있는지는 락 안에서 방금 읽은 목록으로 본다(동시 삭제와 겨루지 않는다)
    return mutate(who, isCurrent, async list => {
      const trends = await readTrends();
      const all = allOf(list, trends);
      const picked = wanted.map(id => all.find(c => c.id === id));
      if (picked.some(c => !c)) return {ok: false, code: 'NOT_FOUND'};
      list.selected = wanted;
      // GE6: 고른 트렌드는 스냅샷으로 함께 둔다(해제하면 함께 지운다)
      list.pinnedTrends = picked.map(pinOf).filter(Boolean);
      return {ok: true, selected: wanted};
    });
  }
  async function applyPreset(who, {packId, isCurrent} = {}) {
    if (!PRESET_IDS.includes(packId)) return {ok: false, code: 'VALUE'};
    return select(who, {ids: [packId], isCurrent});
  }
  async function autoPick(who, {canonBrief, isCurrent} = {}) {
    const {list, all} = await candidates(who);
    const ranked = recommendReferencesForCanon(canonBrief || {}, all);
    // GH5: 정본과 실제로 일치한 후보만 자동 선택하고, 적격 후보가 없으면 기존 선택을 보존한 채 NO_MATCH 반환
    const ids = ranked.filter(r => r.matched && r.score > 30 && (!r.warnings || !r.warnings.length)).slice(0, 3).map(r => r.id);
    if (!ids.length) {
      if (typeof isCurrent === 'function' && !isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      return {ok: false, code: 'NO_MATCH', selected: list.selected, recommendations: ranked.slice(0, 6), recommended: ranked.slice(0, 6)};
    }
    const res = await select(who, {ids, isCurrent});
    return res.ok ? {...res, recommendations: ranked.slice(0, 6), recommended: ranked.slice(0, 6)} : res;
  }
  async function add(who, {url, label = '', isCurrent = () => true} = {}) {
    // GG10: 라벨 상한을 UI maxlength(60) 및 저장 정리 길이(60)와 일치시킨다
    if (typeof url !== 'string' || url.length > 2048 || typeof label !== 'string' || label.length > MAX_LABEL_LEN) return {ok: false, code: 'VALUE'};
    const {validatePageUrl} = require('./office-page-fetch.cjs');
    let parsed;
    try { parsed = validatePageUrl(url.trim()); } catch (e) { return {ok: false, code: e?.status === 'blocked' ? 'URL_BLOCKED' : 'URL'}; }
    if (parsed.protocol !== 'https:') return {ok: false, code: 'URL_HTTPS'};
    // GE5 · GH1: 비밀 꼴 쿼리 및 경로 · 디코딩 쿼리의 개인식별자는 외부 조회 전에 거절한다
    if (C.hasSecret(url + ' ' + label) || hasSecretQuery(parsed) || hasUrlPii(parsed)) return {ok: false, code: 'SECRET_DETECTED'};
    parsed.hash = '';
    const href = parsed.href;
    // GG11: 정규화된 href 기준으로 길이 상한(512)을 일관되게 검사한다
    if (href.length > MAX_URL_LEN) return {ok: false, code: 'VALUE'};
    const id = refId('url', href);
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
    // GE13: 바깥 주소를 읽기 전에 중복과 상한부터 본다(락 안에서 한 번 더 본다)
    const before = await readList(who);
    // GG1: readList 동안 계정 전환 · 로그아웃이 있었으면 바깥 HTTP 요청을 보내지 않는다
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
    if (before.urls.some(u => u.id === id)) return {ok: false, code: 'DUPLICATE'};
    if (before.urls.length >= MAX_URLS) return {ok: false, code: 'LIMIT'};
    let signals = null;
    if (typeof fetchSignals === 'function') {
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      try {
        signals = await fetchSignals(href);
      } catch (e) {
        // GG2: SSRF · 차단 리디렉트 · 비밀 리디렉트는 null로 삼키지 않고 저장 자체를 거절한다
        if (isBlockedSignalError(e)) {
          return {ok: false, code: e?.code === 'SECRET_DETECTED' || e?.reason === 'SECRET_DETECTED' ? 'SECRET_DETECTED' : 'URL_BLOCKED'};
        }
        signals = null;
      }
      if (isBlockedSignalResult(signals)) {
        return {ok: false, code: signals?.code === 'SECRET_DETECTED' || signals?.reason === 'SECRET_DETECTED' ? 'SECRET_DETECTED' : 'URL_BLOCKED'};
      }
    }
    if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
    return mutate(who, isCurrent, list => {
      if (list.urls.some(u => u.id === id)) return {ok: false, code: 'DUPLICATE'};
      if (list.urls.length >= MAX_URLS) return {ok: false, code: 'LIMIT'};
      const clean = safeText(label, MAX_LABEL_LEN);
      const ctaList = Array.isArray(signals?.cta) ? signals.cta.slice(0, 2).map(x => safeText(x, 60)).filter(Boolean) : [];
      list.urls.unshift({id, url: href, label: clean, addedAt: now(), status: signals ? 'read' : 'saved',
        signals: signals ? {title: safeText(signals.title, 120), description: safeText(signals.description, 200), background: ['dark', 'light'].includes(signals.background) ? signals.background : 'unknown',
          colors: (Array.isArray(signals.colors) ? signals.colors : []).map(c => (typeof c === 'string' ? c : c?.hex)).filter(c => /^#[0-9a-f]{6}$/i.test(c || '')).slice(0, 6),
          layout: safeText([signals.structure?.sections ? `구역 ${signals.structure.sections}개` : '', ctaList.length ? '행동 단추 ' + ctaList.join(', ') : ''].filter(Boolean).join(', '), 160)} : null});
      return {ok: true, id};
    });
  }
  async function remove(who, {id, isCurrent = () => true} = {}) {
    if (typeof id !== 'string' || !/^url-[0-9a-f]{12}$/.test(id)) return {ok: false, code: 'VALUE'};
    return mutate(who, isCurrent, list => {
      const before = list.urls.length;
      list.urls = list.urls.filter(u => u.id !== id);
      if (list.urls.length === before) return {ok: false, code: 'NOT_FOUND'};
      list.selected = list.selected.filter(x => x !== id);
      list.pinnedTrends = (list.pinnedTrends || []).filter(p => list.selected.includes(p.id));
      return {ok: true};
    });
  }
  /* 시안 지시에 넣을 고른 참고의 시그널(경로 없음) */
  async function selectedSignals(who) {
    const {list, all} = await candidates(who);
    // GE8: 내보내는 모든 글에 비밀값 검사와 개인 식별자 가림을 거친다
    return list.selected.map(id => all.find(c => c.id === id)).filter(Boolean).map(c => ({id: c.id, label: safeText(c.label, 80), background: ['dark', 'light'].includes(c.background) ? c.background : 'unknown',
      layout: safeText(c.layout, 200), colors: (Array.isArray(c.colors) ? c.colors : []).map(normHex).filter(Boolean).map(h => h.toUpperCase()).slice(0, 6),
      tags: (c.tags || []).map(t => safeText(t, 40)).filter(Boolean).slice(0, 8)}));
  }
  return {snapshot, select, applyPreset, autoPick, add, remove, selectedSignals};
}

/* 공개 주소에서 디자인 시그널만 읽는 기본 읽개(office-page-fetch의 공개 주소 확인 · 리디렉트 검사 · 크기 상한) */
function createSignalFetcher({fetcher: customFetcher = null} = {}) {
  const {createPageFetcher, validatePageUrl} = require('./office-page-fetch.cjs');
  const {extractDesignSignals} = require('./office-homepage-html.cjs');
  const fetcher = customFetcher || createPageFetcher({gapMs: 0});
  return async url => {
    const run = fetcher.newRun();
    const res = await run.read(url);
    // GG2 · GI3: 차단(SSRF · 사설 IP · 차단/비허용 리디렉트)과 비밀 리디렉트 · finalUrl 검증 실패는 예외로 저장을 막는다
    if (res?.reason === 'SECRET_DETECTED') throw fail('SECRET_DETECTED');
    if (res?.status === 'blocked') throw Object.assign(fail('URL_BLOCKED'), {status: 'blocked', http: res.http || 0});
    if (res?.status === 'error' && [301, 302, 303, 307, 308].includes(res.http)) throw Object.assign(fail('URL_BLOCKED'), {status: 'blocked', http: res.http});
    if (res?.status === 'ok' && res.finalUrl) {
      if (typeof res.finalUrl !== 'string') throw Object.assign(fail('URL_BLOCKED'), {status: 'blocked'});
      let parsedFinal;
      try { parsedFinal = validatePageUrl(res.finalUrl.trim()); }
      catch { throw Object.assign(fail('URL_BLOCKED'), {status: 'blocked'}); }
      if (C.hasSecret(res.finalUrl) || hasSecretQuery(parsedFinal) || hasUrlPii(parsedFinal)) throw fail('SECRET_DETECTED');
      if (parsedFinal.protocol !== 'https:' || !safeRefUrl(res.finalUrl, {maxLen: 2048})) throw Object.assign(fail('URL_BLOCKED'), {status: 'blocked'});
    }
    return res?.status === 'ok' && res.text ? extractDesignSignals(res.text) : null;
  };
}

module.exports = {createDesignRefs, createSignalFetcher, recommendReferencesForCanon, readTrendArchive, safeRefUrl, isValidSavedUrl, hasSecretQuery, hasUrlPii, normHex, hexesIn, PRESETS, PRESET_IDS, MAX_SELECTED, MAX_URLS, MAX_URL_LEN, MAX_LABEL_LEN};
