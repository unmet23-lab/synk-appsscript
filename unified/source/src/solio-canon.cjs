'use strict';
/*
 * 솔리오 「사업계획서 정본」(설계 2.1, 2026-12-08). 모든 로그인 회원의 단일 본질 저장소다.
 * - 저장: userData/SolioCanon/<subjectHash>/canon.json(최대 256KB) + history/<recordId>.json(최근 20판, 총 2MB).
 * - 낙관적 동시성: save · importBizplan · revert는 화면이 읽은 expectedVersion을 받는다. 락 안에서 다르면 VERSION_CONFLICT와 최신 정본.
 * - 가져오기: 원클릭 심사본(userData/Solio/Office/<회원>/features/bizplan/oneclick)과 개발판 부서 bizplan 가운데 최신 유효 읽기.
 * - 초안 · 보강: AI 제안만 돌려주고 저장하지 않는다. 확인되지 않은 숫자는 [확인 필요]로 바꾼다.
 * - 통합: resolveMergedPlan이 정본 → 원클릭 → 부서 순으로 칸 단위 보충을 한다. planBrief · latestPlanSnapshot의 반환 꼴은 그대로다.
 */
const {constants: FS_CONST} = require('node:fs');
const fs = require('./write-guard.cjs').fsp;
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const C = require('./solio-design-common.cjs');
const {compareNotice: comparePlanText} = require('./solio-notice-compare.cjs');
const {safeHttpsUrl, makeFact, missingFact, FIELD_NAMES, LIMITS: PROFILE_LIMITS} = require('./bizplan-profile-schema.cjs');

const {clean, cleanMulti, scrub, fail, plainObject} = C;
const CANON_MAX_BYTES = 256 * 1024;
const OPEN_READ = FS_CONST.O_NOFOLLOW ? (FS_CONST.O_RDONLY | FS_CONST.O_NOFOLLOW) : 'r';
const CANON_READ_ERRORS = Object.freeze(new Set(['AUTH_CHANGED', 'CORRUPT', 'SYMLINK_FORBIDDEN', 'TOO_LARGE', 'STORAGE']));
const HISTORY_MAX = 20;
const HISTORY_MAX_BYTES = 2 * 1024 * 1024;
const RECORD_ID = /^\d{8}T\d{6}Z-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const STAGES = Object.freeze(['', 'idea', 'early', 'operating', 'growth']);
const SOURCE_KINDS = Object.freeze(['manual', 'imported', 'guided']);
const CHECK = '[확인 필요]';
const SECTIONS = Object.freeze({
  identity: Object.freeze({brandName: 80, oneLiner: 200, industry: 200, stage: 0}),
  essence: Object.freeze({problem: 1000, solution: 1000, products: 1000, pricing: 1000, differentiators: 1000, proof: 1000}),
  audience: Object.freeze({targetCustomers: 1000, customerPain: 1000, conversionGoal: 1000, channels: 1000}),
  taste: Object.freeze({brandMood: 1000, voiceTone: 1000, visualKeywords: 0, avoidStyle: 1000, avoidColors: 1000, referenceNotes: 1000}),
});
const SECTION_NAMES = Object.freeze(Object.keys(SECTIONS));
/* 완성도 배점(설계 2.1: 정체성 25, 본질 30, 고객 25, 취향 20) */
const WEIGHTS = Object.freeze({
  identity: {brandName: 7, oneLiner: 8, industry: 6, stage: 4},
  essence: {problem: 6, solution: 6, products: 6, pricing: 4, differentiators: 5, proof: 3},
  audience: {targetCustomers: 8, customerPain: 6, conversionGoal: 6, channels: 5},
  taste: {brandMood: 5, voiceTone: 4, visualKeywords: 4, avoidStyle: 3, avoidColors: 2, referenceNotes: 2},
});
const LABELS = Object.freeze({brandName: '브랜드 이름', oneLiner: '한 줄 소개', industry: '업종', stage: '현재 단계', problem: '해결하는 문제', solution: '해법',
  products: '상품과 서비스', pricing: '가격 구조', differentiators: '차별점', proof: '확인된 근거와 성과', targetCustomers: '핵심 고객', customerPain: '고객의 고민',
  conversionGoal: '원하는 행동과 전환 목표', channels: '주요 유입 통로', brandMood: '원하는 분위기', voiceTone: '말투', visualKeywords: '핵심 시각 낱말',
  avoidStyle: '피하고 싶은 느낌', avoidColors: '피할 색', referenceNotes: '참고 메모'});
const SECTION_LABELS = Object.freeze({identity: '사업 정체성', essence: '사업 본질과 경쟁력', audience: '목표 고객과 전환', taste: '디자인과 브랜드 취향'});

const COMPETITOR_URL_MAX = 512;
const MASK = '[가림]';
const hasRealText = s => typeof s === 'string' && s.replaceAll(MASK, '').trim().length > 0;
const FIELD_CTX = Object.freeze({brandName: '브랜드', oneLiner: '소개', industry: '업종', problem: '문제', solution: '해법', products: '상품',
  pricing: '가격', differentiators: '차별점', proof: '성과', targetCustomers: '고객', customerPain: '고민', conversionGoal: '전환', channels: '유입',
  brandMood: '분위기', voiceTone: '말투', visualKeywords: '시각', avoidStyle: '피할 스타일', avoidColors: '피할 색', referenceNotes: '참고'});
const IMPORT_FIELDS = Object.freeze(['title', 'overview', 'industry', 'products', 'pricing', 'differentiators', 'targetCustomers', 'tone']);
const IMPORT_CANON_KEYS = Object.freeze(['identity.brandName', 'identity.oneLiner', 'identity.industry', 'essence.products', 'essence.pricing', 'essence.differentiators', 'audience.targetCustomers', 'taste.voiceTone']);
const VALID_CANON_KEYS = new Set(SECTION_NAMES.flatMap(s => Object.keys(SECTIONS[s]).map(f => `${s}.${f}`)));

// ───────────── 꼴 ─────────────

function emptyCanon() {
  const canon = {v: 1, updatedAt: 0, version: 0, source: {kind: 'manual', bizplanReadId: null, importedAt: null, importedFields: []}};
  for (const [section, fields] of Object.entries(SECTIONS)) {
    canon[section] = {};
    for (const k of Object.keys(fields)) canon[section][k] = k === 'visualKeywords' ? [] : '';
  }
  canon.competitors = [];
  return canon;
}
const EXPORT_STALE_MS = 10 * 60_000;
const EXPORT_FILE_RE = /^export-for-review-[0-9a-f-]{36}\.md$/;

/* 글 한 칸: 비밀값은 거절, 개인 식별자는 길이 자르기 전에 가림, 상한으로 자른다(Q4 · Q51) */
function fieldText(value, max, single) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw fail('VALUE');
  if (C.hasSecret(value)) throw fail('SECRET_DETECTED');
  const masked = scrub(value);
  const full = single ? clean(masked, masked.length) : cleanMulti(masked, masked.length);
  if (!full) return '';
  let text = single ? clean(full, max) : cleanMulti(full, max);
  if (text.length < full.length) {
    const half = /\[(?:가림?)?$/.exec(text);
    if (half && full.slice(half.index).startsWith('[가림]')) text = text.slice(0, half.index).trimEnd();
  }
  return text ? (single ? clean(scrub(text), max) : cleanMulti(scrub(text), max)) : '';
}
/* C3: 경쟁사 주소는 공백 정리 뒤 비밀값 · 공개 HTTPS · 개인식별자(scrub 변화)까지 한 번에 검증한다 */
function cleanCompetitorUrl(raw, {strict = false} = {}) {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') { if (strict) throw fail('VALUE'); return ''; }
  if (C.hasSecret(raw)) { if (strict) throw fail('SECRET_DETECTED'); return ''; }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > COMPETITOR_URL_MAX) { if (strict) throw fail('VALUE'); return ''; }
  if (trimmed.includes(CHECK)) { if (strict) throw fail('URL'); return ''; }
  const safe = safeHttpsUrl(trimmed);
  if (!safe || C.hasSecret(safe) || scrub(trimmed) !== trimmed || scrub(safe) !== safe) {
    if (strict) throw fail('URL');
    return '';
  }
  return trimmed;
}
/* 화면이나 파일에서 온 정본 조각을 v1 꼴로 다시 짓는다. 모르는 칸은 버리고, 빠진 칸은 base 값을 쓴다 */
function normalizeCanon(input, base = emptyCanon()) {
  if (!plainObject(input)) throw fail('VALUE');
  const out = structuredClone(base);
  for (const [section, fields] of Object.entries(SECTIONS)) {
    const part = input[section];
    if (part === undefined) continue;
    if (!plainObject(part)) throw fail('VALUE');
    for (const [k, max] of Object.entries(fields)) {
      if (!Object.hasOwn(part, k)) continue;
      const v = part[k];
      if (k === 'stage') { if (!STAGES.includes(v ?? '')) throw fail('VALUE'); out[section][k] = v ?? ''; continue; }
      if (k === 'visualKeywords') {
        if (!Array.isArray(v) || v.length > 40) throw fail('VALUE');
        out[section][k] = [...new Set(v.map(x => fieldText(x, 30, true)).filter(Boolean))].slice(0, 10);
        continue;
      }
      out[section][k] = fieldText(v, max, ['brandName', 'oneLiner', 'industry'].includes(k));
    }
  }
  if (input.competitors !== undefined) {
    if (!Array.isArray(input.competitors) || input.competitors.length > 20) throw fail('VALUE');
    const rows = [];
    for (const row of input.competitors) {
      if (!plainObject(row)) throw fail('VALUE');
      const name = fieldText(row.name ?? '', 80, true), note = fieldText(row.note ?? '', 200, true);
      const url = cleanCompetitorUrl(row.url, {strict: true});
      if (name || url || note) rows.push({name, url, note});
    }
    out.competitors = rows.slice(0, 8);
  }
  return out;
}
/* 디스크의 정본을 믿지 않고 다시 지어 본다. 망가졌으면 null */
function reviveCanon(raw) {
  try {
    if (!plainObject(raw) || raw.v !== 1 || !Number.isSafeInteger(raw.version) || raw.version < 0) return null;
    if (!SECTION_NAMES.every(s => plainObject(raw[s])) || !Array.isArray(raw.competitors)) return null;
    if (raw.source !== undefined && !plainObject(raw.source)) return null;
    if (raw.updatedAt !== undefined && (!Number.isSafeInteger(raw.updatedAt) || raw.updatedAt < 0)) return null;
    const canon = normalizeCanon(raw);
    canon.version = raw.version;
    canon.updatedAt = Number.isSafeInteger(raw.updatedAt) ? raw.updatedAt : 0;
    const src = plainObject(raw.source) ? raw.source : {};
    const kind = SOURCE_KINDS.includes(src.kind) ? src.kind : 'manual';
    const importedFields = Array.isArray(src.importedFields)
      ? [...new Set(src.importedFields.filter(k => typeof k === 'string' && VALID_CANON_KEYS.has(k)))]
      : [];
    canon.source = {kind, bizplanReadId: typeof src.bizplanReadId === 'string' && src.bizplanReadId.length <= 120 ? src.bizplanReadId : null,
      importedAt: Number.isSafeInteger(src.importedAt) ? src.importedAt : null, importedFields};
    return canon;
  } catch { return null; }
}

// ───────────── 완성도 ─────────────

/* GC8 · GB13 · Carbon-B2 · GA19: [확인 필요]가 든 문장 · 절만 제외하고 같은 줄의 확정 문장은 보존한다 */
const UNCONFIRMED_CLAUSE_SEP = /[;；]+|(?<!\d)[,，]|[,，](?!\d{3}(?!\d))/;
function splitSentences(t) {
  const urls = [];
  const masked = t.replace(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]*[A-Za-z0-9/_~#&%=-]/gi, u => `\uE000${urls.push(u) - 1}\uE001`);
  return masked.split(/(?<=[!?。])(?![!?。])\s*|(?<=\.)(?:\s+|$|(?=[가-힣\[]))|(?<=[가-힣]\.)(?![.\d])/)
    .map(s => s.replace(/\uE000(\d+)\uE001/g, (_, i) => urls[+i]).trim()).filter(Boolean);
}
function stripUnconfirmedLine(line) {
  const t = typeof line === 'string' ? line.trim() : '';
  if (!t) return '';
  if (!t.includes(CHECK)) return t;
  const kept = [];
  for (const s of splitSentences(t)) {
    if (!s.includes(CHECK)) { kept.push(s); continue; }
    const clauses = s.split(UNCONFIRMED_CLAUSE_SEP).map(p => p.trim()).filter(p => p && !p.includes(CHECK));
    if (clauses.length) kept.push(clauses.join(', '));
  }
  return kept.join(' ').trim();
}
function confirmedText(v) {
  if (typeof v !== 'string' || !v.trim()) return '';
  const out = v.includes(CHECK) ? v.split(/\r?\n/).map(stripUnconfirmedLine).filter(Boolean).join('\n') : v.trim();
  return hasRealText(out) ? out : '';
}
const textOf = v => (Array.isArray(v) ? v.map(x => confirmedText(typeof x === 'string' ? x : '')).filter(Boolean).join(' ') : confirmedText(typeof v === 'string' ? v : '')).replaceAll(MASK, '').trim();
function filled(section, field, value) {
  if (field === 'stage') return STAGES.includes(value) && !!value;
  if (field === 'visualKeywords') return Array.isArray(value) && value.some(x => textOf(x));
  const t = textOf(value);
  // 브랜드 이름은 짧아도 이름이다. 나머지 핵심 칸은 4자 이상이어야 채운 것으로 본다(설계 2.1)
  return field === 'brandName' ? [...t].length >= 1 : [...t].length >= 4;
}
/* GB3 · GB8: 실제 공란인지([확인 필요]만 있는 값도 미입력으로 본다). 빈 칸 채우기 · 초안 · 브리프 보충 판정에 쓴다 */
function hasAnyValue(value) {
  if (Array.isArray(value)) return value.some(x => typeof x === 'string' && textOf(x).length > 0);
  return typeof value === 'string' && textOf(value).length > 0;
}
/* GB4 · GB8 · GB12: 정본에 회원이 실제로 채운 칸이나 경쟁사가 하나라도 있는가 */
function canonHasAny(canon) {
  if (!plainObject(canon)) return false;
  for (const [section, fields] of Object.entries(SECTIONS)) for (const k of Object.keys(fields)) if (hasAnyValue(canon[section]?.[k])) return true;
  return Array.isArray(canon.competitors) && canon.competitors.some(c => hasAnyValue(c?.name) || hasAnyValue(c?.url) || hasAnyValue(c?.note));
}
/* GB9 · GB10: 정본의 4개 섹션과 경쟁사 내용이 완전히 같은지 비교한다 */
function canonContentEqual(a, b) {
  if (!plainObject(a) || !plainObject(b)) return false;
  for (const [section, fields] of Object.entries(SECTIONS)) {
    for (const k of Object.keys(fields)) {
      const av = a[section]?.[k], bv = b[section]?.[k];
      if (Array.isArray(av) || Array.isArray(bv)) {
        if (!Array.isArray(av) || !Array.isArray(bv) || av.length !== bv.length || av.some((x, i) => x !== bv[i])) return false;
      } else if (av !== bv) return false;
    }
  }
  const ac = Array.isArray(a.competitors) ? a.competitors : [];
  const bc = Array.isArray(b.competitors) ? b.competitors : [];
  if (ac.length !== bc.length) return false;
  return ac.every((r, i) => r?.name === bc[i]?.name && r?.url === bc[i]?.url && r?.note === bc[i]?.note);
}
function sameCanonSnapshot(a, b) {
  return !!a && !!b && a.version === b.version && a.source?.kind === b.source?.kind && canonContentEqual(a, b);
}
/* GB6 · C1: 정본에서 회원이 직접 쓴 글 칸만 모은 원문. 숫자만 적힌 줄에는 칸 문맥(가격 · 고객 등)을 덧붙인다 */
function canonUserText(canon) {
  if (!plainObject(canon)) return '';
  const parts = [];
  const pushLine = (ctx, line) => {
    // r7 GC5: 미확인([확인 필요]) 문장은 AI 제안 숫자 근거에서 제외해 미확인 수치가 확정 성과로 승격되지 않게 한다
    const t = stripUnconfirmedLine(line).trim();
    if (!t) return;
    const hasNoun = metricWords(t.replace(NUM_RE(), ' ')).some(w => !STRICT_QUALIFIERS.has(w) && !NEG_PREFIX_RE.test(w));
    parts.push(!hasNoun && ctx ? `${ctx} ${t}` : t);
  };
  for (const [section, fields] of Object.entries(SECTIONS)) {
    for (const k of Object.keys(fields)) {
      if (k === 'stage') continue;
      const v = canon[section]?.[k], ctx = FIELD_CTX[k] || '';
      if (Array.isArray(v)) { for (const x of v) if (typeof x === 'string') pushLine(ctx, x); }
      else if (typeof v === 'string' && v) { for (const line of v.split(/\r?\n/)) pushLine(ctx, line); }
    }
  }
  for (const c of Array.isArray(canon.competitors) ? canon.competitors : []) {
    if (typeof c?.name === 'string') pushLine('', c.name);
    if (typeof c?.note === 'string') {
      for (const line of c.note.split(/\r?\n/)) pushLine('', line);
    }
  }
  return parts.filter(Boolean).join('\n');
}
function computeCanonReadiness(canon) {
  const c = plainObject(canon) ? canon : emptyCanon();
  const axes = {}, missingFields = [];
  let total = 0;
  for (const [section, weights] of Object.entries(WEIGHTS)) {
    let score = 0, max = 0;
    for (const [field, w] of Object.entries(weights)) {
      max += w;
      if (filled(section, field, c[section]?.[field])) score += w;
      else missingFields.push({section, field, label: LABELS[field]});
    }
    axes[section] = {score, max, label: SECTION_LABELS[section]};
    total += score;
  }
  return {percent: Math.max(0, Math.min(100, Math.round(total))), axes, missingFields, missingCount: missingFields.length};
}

// ───────────── 정규화 · 통합 ─────────────

/* 줄바꿈 · 세미콜론(필요 시 천 단위 숫자 쉼표 제외 쉼표)으로 나눠 제어 글자를 지우고 200자, [확인 필요] · 비밀값 제외, 중복 제거, 최대 6개(GB7 · GC9) */
function canonFieldList(raw, {splitComma = true} = {}) {
  const sep = splitComma ? /[\r\n;，；]+|(?<!\d),|,(?!\d{3}(?!\d))/ : /[\r\n;；]+/;
  const parts = (Array.isArray(raw) ? raw : [raw]).flatMap(x => (typeof x === 'string' ? x.split(sep) : []));
  const out = [];
  for (const rawPart of parts) {
    if (C.hasSecret(rawPart)) continue;
    const p = rawPart.includes(CHECK) ? stripUnconfirmedLine(rawPart) : rawPart;
    if (!p || p.includes(CHECK)) continue;
    const v = clean(p, 200);
    if (!v || !hasRealText(v) || C.hasSecret(v) || out.includes(v)) continue;
    out.push(v);
    if (out.length >= 6) break;
  }
  return out;
}
/* GB5 · GB7: 하위 계획서에서 이미 구조화된 사실 목록은 쉼표로 다시 쪼개지 않고 정리 · [확인 필요]/비밀값 제외 · 중복 제거 · 최대 6개만 적용한다 */
function cleanFactList(items) {
  const out = [];
  for (const raw of Array.isArray(items) ? items : []) {
    if (typeof raw !== 'string' || raw.includes(CHECK) || C.hasSecret(raw)) continue;
    const v = clean(raw, 200);
    if (!v || !hasRealText(v) || C.hasSecret(v) || out.includes(v)) continue;
    out.push(v);
    if (out.length >= 6) break;
  }
  return out;
}
const PLAN_FIELDS = Object.freeze(['title', 'industry', 'targetCustomers', 'differentiators', 'products']);
/* GB11 · GA32: 수동 입력과 가져온 사실의 경계를 필드별로 보존한다 */
function fieldSplitComma(canon, key, raw) {
  if (typeof raw !== 'string' || /[;；\r\n]/.test(raw)) return false;
  const imp = canon.source?.importedFields;
  return !(Array.isArray(imp) && imp.includes(key));
}
function canonPlanFields(canon) {
  if (!canon) return Object.fromEntries(PLAN_FIELDS.map(f => [f, []]));
  return {title: canonFieldList([canon.identity.brandName, canon.identity.oneLiner], {splitComma: false}),
    industry: canonFieldList(canon.identity.industry, {splitComma: fieldSplitComma(canon, 'identity.industry', canon.identity.industry)}),
    targetCustomers: canonFieldList(canon.audience.targetCustomers, {splitComma: fieldSplitComma(canon, 'audience.targetCustomers', canon.audience.targetCustomers)}),
    differentiators: canonFieldList(canon.essence.differentiators, {splitComma: fieldSplitComma(canon, 'essence.differentiators', canon.essence.differentiators)}),
    products: canonFieldList(canon.essence.products, {splitComma: fieldSplitComma(canon, 'essence.products', canon.essence.products)})};
}
/* 정본 칸 → 사업계획서 프로필 칸(12개). 정본에 없는 칸은 빈 배열 */
function canonProfileFields(canon) {
  const base = canonPlanFields(canon);
  if (!canon) return {};
  return {...base, overview: canonFieldList(canon.identity.oneLiner, {splitComma: false}),
    pricing: canonFieldList(canon.essence.pricing, {splitComma: false}),
    tone: canonFieldList(canon.taste.voiceTone, {splitComma: false})};
}
/* GC5 · r8 GA5: 비밀값 · [확인 필요]를 거르되 근거 문장의 다른 절에만 [확인 필요]가 붙은 확정 사실은 보존한다 */
const compactFact = s => String(s ?? '').replace(/[\s:·,()[\]'"`-]+/g, '').toLowerCase();
function snippetConfirmsFact(snippet, value) {
  if (!snippet.includes(CHECK)) return true;
  const confirmed = snippet.split(/\r?\n/).map(stripUnconfirmedLine).filter(Boolean).join(' ').trim();
  if (!confirmed) return false;
  const vKey = compactFact(value);
  if (!vKey) return false;
  if (compactFact(confirmed).includes(vKey)) return true;
  if (compactFact(snippet).includes(vKey)) return false;
  const nums = [...new Set(String(value).match(/\d+(?:[.,]\d+)*/g) || [])];
  if (nums.some(n => !confirmed.includes(n))) return false;
  const toks = [...new Set(String(value).toLowerCase().split(/[\s,.;:/()[\]'"`-]+/).filter(w => [...w].length >= 2))];
  return toks.length > 0 && toks.every(t => confirmed.toLowerCase().includes(t));
}
function factSafe(f) {
  if (!plainObject(f) || f.status !== 'known' || typeof f.value !== 'string' || f.value.includes(CHECK) || C.hasSecret(f.value)) return false;
  if (typeof f.sourceSnippet === 'string' && !snippetConfirmsFact(f.sourceSnippet, f.value)) return false;
  if (typeof f.appliesTo?.value === 'string' && f.appliesTo.value.includes(CHECK)) return false;
  if (typeof f.rowTerms?.value === 'string' && f.rowTerms.value.includes(CHECK)) return false;
  try { return !C.hasSecret(JSON.stringify(f)); } catch { return false; }
}
const knownOf = (profile, field) => [...new Set((profile?.fields?.[field] || []).filter(factSafe).map(f => f.value))];

/* GB17: 상한(CANON_MAX_BYTES + 1)까지만 열어 읽는다. 큰 파일 전체를 메모리에 올리지 않고 TOO_LARGE로 막는다 */
async function readBoundedUtf8(file, maxBytes, rootBoundary) {
  await C.assertNotSymlink(file, {checkParentsUpTo: rootBoundary});
  const fh = await fs.open(file, OPEN_READ);
  try {
    const st = await fh.stat();
    if (!st.isFile()) throw fail('CORRUPT');
    if (st.size > maxBytes) throw fail('TOO_LARGE');
    const chunks = [];
    let total = 0;
    const limit = maxBytes + 1;
    while (total < limit) {
      const need = Math.min(32 * 1024, limit - total);
      const buf = Buffer.allocUnsafe(need);
      const {bytesRead} = await fh.read(buf, 0, need, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > maxBytes) throw fail('TOO_LARGE');
      chunks.push(buf.subarray(0, bytesRead));
    }
    return Buffer.concat(chunks, total).toString('utf8');
  } finally {
    await fh.close();
  }
}
/* GB16 · GB17: ENOENT만 null이고, 손상 · 초과 · 링크 · 읽기 오류는 그대로 드러낸다 */
async function readCanonAt(file, rootBoundary) {
  let raw;
  try {
    raw = await readBoundedUtf8(file, CANON_MAX_BYTES, rootBoundary);
  } catch (e) {
    if (e?.code === 'ENOENT') return null;
    if (e?.code === 'ELOOP' || e?.code === 'SYMLINK_FORBIDDEN') throw fail('SYMLINK_FORBIDDEN');
    if (e?.code === 'TOO_LARGE' || e?.code === 'CORRUPT') throw e;
    if (e?.code === 'EISDIR') throw fail('CORRUPT');
    throw fail('STORAGE');
  }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw fail('CORRUPT'); }
  const canon = reviveCanon(parsed);
  if (!canon) throw fail('CORRUPT');
  return canon;
}
/* 회원의 정본을 락 없이 읽는다(소비자 쪽 읽기 전용). ENOENT만 null이고 오류는 전파한다(GB16) */
async function readCanonFile(userData, member) {
  if (!userData || typeof member !== 'string' || !member) return null;
  const root = path.join(path.resolve(userData), 'SolioCanon');
  const dir = C.memberRoot(root, C.memberSubjectHash(member));
  return readCanonAt(path.join(dir, 'canon.json'), root);
}
const ONECLICK = Object.freeze({id: 'oneclick', folder: null, name: '사업계획서'});
const readTime = read => [read?.analyzedAt, read?.updatedAt, read?.at].map(Number).find(v => Number.isFinite(v) && v > 0) ?? 0;
/* GC2: 계획서 읽기에서 ENOENT만 없음으로 보고, 권한 · 손상 · 읽기 오류는 전파한다 */
function rethrowPlanError(e) {
  if (e?.code === 'BROKEN' || e?.code === 'CORRUPT') throw fail('CORRUPT');
  if (CANON_READ_ERRORS.has(e?.code)) throw e;
  throw fail('STORAGE', {cause: e});
}
function trackPlanReads(userDataBase, member, deptId, io) {
  const {createFeatureStore} = require('./office-features.cjs');
  const base = createFeatureStore(userDataBase, io);
  const readsDir = path.resolve(path.join(base.dir(member, 'bizplan', deptId), 'reads'));
  let readErr = null;
  const store = {...base, async readJson(file, opts) {
    try { return await base.readJson(file, opts); }
    catch (e) {
      if (path.dirname(path.resolve(String(file))) === readsDir && e?.code !== 'ENOENT' && !readErr) readErr = e;
      throw e;
    }
  }};
  return {store, getError: () => readErr};
}
/* GB7 · GB8: 원클릭 · 부서 폴더에서 최신순으로 본문 · 유효 사실이 있고 원본이 바뀌지 않은 첫 심사본을 고른다 */
const READ_FILE_RE = /^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/;
function profileHasUsableFacts(profile, importable = false) {
  if (profile?.version !== 1) return false;
  const list = importable ? IMPORT_FIELDS : FIELD_NAMES;
  return list.some(f => knownFactsOf(profile, f).length > 0) || knownCompetitorsOf(profile).length > 0;
}
async function latestScoresForRead(store, baseDir, io, readId) {
  const dir = path.join(baseDir, 'scores');
  let names;
  try { names = (await io.readdir(dir)).filter(n => READ_FILE_RE.test(n)).sort().reverse(); } catch { return null; }
  for (const n of names) {
    try {
      const r = await store.readJson(path.join(dir, n));
      if (r && r.id === n.slice(0, -5) && r.readId === readId && Array.isArray(r.judges) && r.scale === 'mark3-rubric' && Array.isArray(r.rubric)) return r;
    } catch { /* ignore */ }
  }
  return null;
}
async function readLatestValidPlan(userDataBase, member, dept, io, {importable = false} = {}) {
  const bizplan = require('./office-feature-bizplan.cjs');
  const {extractProfile} = require('./bizplan-profile-extractor.cjs');
  const tracked = trackPlanReads(userDataBase, member, dept.id, io);
  const snap = await bizplan.snapshot({store: tracked.store, member, dept, io});
  if (tracked.getError()) rethrowPlanError(tracked.getError());
  const pick = cand => {
    if (!cand?.read || cand.read.status === 'failed' || !Array.isArray(cand.read.paragraphs) || !cand.read.paragraphs.length) return null;
    if (cand.planChanged === true || cand.read.plan?.samePlan === false) return null;
    const profile = extractProfile(cand);
    return profileHasUsableFacts(profile, importable) ? {at: readTime(cand.read), profile, snap: cand, departmentId: dept.id} : null;
  };
  const first = pick(snap);
  if (first) return first;
  if (!snap?.read) return null;
  const baseDir = tracked.store.dir(member, 'bizplan', dept.id);
  const readsDir = path.join(baseDir, 'reads');
  let names;
  try { names = (await io.readdir(readsDir)).filter(n => READ_FILE_RE.test(n)).sort().reverse(); }
  catch (e) { if (e?.code === 'ENOENT') return null; rethrowPlanError(e); }
  let list = null;
  try { list = await tracked.store.readJson(path.join(baseDir, 'list.json'), {missing: null}); } catch { list = null; }
  const listPlan = list?.plan && typeof list.plan.path === 'string' ? list.plan : null;
  for (const name of names) {
    const id = name.slice(0, -5);
    if (id === snap.read.id) continue;
    let rec;
    try { rec = await tracked.store.readJson(path.join(readsDir, name)); }
    catch (e) { if (e?.code === 'ENOENT') continue; rethrowPlanError(e); }
    if (!rec || rec.id !== id || rec.status === 'failed' || !Array.isArray(rec.paragraphs) || !rec.paragraphs.length) continue;
    const samePlan = !!listPlan && !!rec.plan && rec.plan.path === listPlan.path;
    if (!samePlan) continue;
    let planChanged = true;
    if (rec.plan?.stat && Number.isFinite(rec.plan.stat.size) && Number.isFinite(rec.plan.stat.mtimeMs)) {
      try { const st = await io.stat(listPlan.path); planChanged = st.size !== rec.plan.stat.size || Math.round(st.mtimeMs) !== rec.plan.stat.mtimeMs; }
      catch { planChanged = true; }
    }
    if (planChanged) continue;
    const cand = {...snap, planChanged: false, read: {...rec, plan: {...(rec.plan || {}), samePlan: true},
      paragraphs: rec.paragraphs, sections: rec.sections || [], items: rec.items || [], notes: rec.notes || []},
      scores: await latestScoresForRead(tracked.store, baseDir, io, rec.id)};
    const hit = pick(cand);
    if (hit) return hit;
  }
  return null;
}
/* 원클릭 심사본(설치판) 최신 읽기 */
async function oneclickPlan(userData, member, io = fs, opts = {}) {
  if (!userData || typeof member !== 'string' || !member) return null;
  try {
    return await readLatestValidPlan(path.join(userData, 'Solio'), member, ONECLICK, io, opts);
  } catch (e) {
    if (e?.code === 'ENOENT' || e?.code === 'ACCOUNT') return null;
    rethrowPlanError(e);
  }
}
/* 개발판 부서 사업계획서 최신 읽기(부서 목록을 모르면 폴더에서 찾는다) */
async function departmentPlan(userData, member, io = fs, departments = null, opts = {}) {
  if (!userData || typeof member !== 'string' || !member) return null;
  try {
    let depts = Array.isArray(departments) ? departments : null;
    if (!depts) {
      // GB13: 시각을 보기 전에 폴더 수를 자르지 않고 유효한 부서 폴더를 모두 훑는다
      try { depts = (await io.readdir(path.join(userData, 'Office', member, 'features', 'bizplan'))).filter(d => /^[A-Za-z0-9_-]{4,32}$/.test(d)).sort().map(id => ({id})); }
      catch (e) { if (e?.code === 'ENOENT') depts = []; else rethrowPlanError(e); }
    }
    let best = null;
    for (const dept of depts) {
      if (!dept?.id || !/^[A-Za-z0-9_-]{4,32}$/.test(dept.id)) continue;
      let hit;
      try { hit = await readLatestValidPlan(userData, member, dept, io, opts); }
      catch (e) { if (e?.code === 'ENOENT') continue; rethrowPlanError(e); }
      if (hit && (!best || hit.at > best.at)) best = hit;
    }
    return best;
  } catch (e) {
    if (e?.code === 'ENOENT' || e?.code === 'ACCOUNT') return null;
    rethrowPlanError(e);
  }
}
/* office 기능 ctx에서 userData를 찾는다: store.dir(member,'bizplan','xxxx') = userData/Office/<회원>/features/bizplan/xxxx */
function userDataOf(ctx) {
  if (typeof ctx?.userData === 'string' && ctx.userData) return ctx.userData;
  try { const d = ctx.store.dir(ctx.member, 'bizplan', 'oneclick'); return path.resolve(d, '..', '..', '..', '..', '..'); } catch { return null; }
}
/* 칸 단위 보충의 사실 묶음. 값 자체가 근거다(정본은 회원이 직접 쓴 글) */
const factsOf = values => {
  const facts = values.map(v => { try { return makeFact(v, v); } catch { return null; } }).filter(f => f?.status === 'known').slice(0, PROFILE_LIMITS.facts);
  return facts.length ? facts : [missingFact()];
};
/* GB6: 정본 가격 줄("상품: 금액 (조건)")을 구조화 가격 사실(appliesTo · rowTerms)로 복원한다 */
const GENERIC_PRICE_LABEL = /^(?:가격|단가|요금|요금제|구독료|이용료|가격대|가격\s*정책|공통\s*단가|기준\s*단가|price|pricing|rate|rates|fee)$/i;
function rowTermsFor(profile, priceFact) {
  if (priceFact?.rowTerms?.status === 'known' && priceFact.rowTerms.value) return clean(priceFact.rowTerms.value, 200);
  if (priceFact?.sourceSnippet?.includes('|')) {
    const matched = knownFactsOf(profile, 'terms').filter(t => t.sourceSnippet === priceFact.sourceSnippet).map(t => clean(t.value, 200)).filter(Boolean);
    if (matched.length) return matched.join(', ');
  }
  return '';
}
/* GB6 · GC6 · GC7: 가격 사실에서 적용 상품 · 금액 · 거래 조건을 모두 표시하고 세 값이 모두 같을 때만 합친다 */
function pricingLinesOf(profile) {
  const seen = new Set(), out = [];
  for (const f of knownFactsOf(profile, 'pricing')) {
    const val = clean(f.value, 200);
    if (!val || !hasRealText(val)) continue;
    const item = f.appliesTo?.status === 'known' ? clean(f.appliesTo.value, 200) : '';
    const terms = rowTermsFor(profile, f);
    const key = JSON.stringify([item, val, terms]);
    if (seen.has(key)) continue;
    seen.add(key);
    const line = item ? `${item}: ${val}${terms ? ` (${terms})` : ''}` : (terms ? `${val} (${terms})` : val);
    if (!C.hasSecret(line)) out.push(line);
  }
  return out;
}
function splitTrailingParens(s) {
  if (!s.endsWith(')')) return null;
  let depth = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === ')') depth++;
    else if (s[i] === '(' && --depth === 0) {
      const head = s.slice(0, i).trim(), inner = s.slice(i + 1, -1).trim();
      return head && inner ? [head, inner] : null;
    }
  }
  return null;
}
function pricingFactsOf(values) {
  const facts = [];
  for (const v of values) {
    try {
      const m = /^(.{1,80}?)\s*(?::\s+|：\s*)(.+)$/.exec(v) || /^([^:：]{1,80}?)(?<!\d)[:：](?!\d|\/\/)\s*(.+)$/.exec(v);
      let built = null;
      if (m) {
        const item = m[1].trim(), rest = m[2].trim();
        if (item && rest && !/^https?$/i.test(item) && !rest.startsWith('//') && !GENERIC_PRICE_LABEL.test(item)) {
          const split = splitTrailingParens(rest);
          const price = split ? split[0] : rest, terms = split ? split[1] : '';
          const f = makeFact(price, v), ap = makeFact(item, v);
          if (f?.status === 'known' && ap?.status === 'known') {
            f.appliesTo = ap;
            if (terms) { const rt = makeFact(terms, v); if (rt?.status === 'known') f.rowTerms = rt; }
            built = f;
          }
        }
      }
      const f = built || makeFact(v, v);
      if (f?.status === 'known') facts.push(f);
    } catch { /* ignore */ }
    if (facts.length >= PROFILE_LIMITS.facts) break;
  }
  return facts.length ? facts : [missingFact()];
}
function competitorsOf(canon) {
  const rows = [];
  for (const c of canon?.competitors || []) {
    if (C.hasSecret(c?.name || '') || C.hasSecret(c?.url || '') || C.hasSecret(c?.note || '')) continue;
    const nameText = confirmedText(c.name), noteText = confirmedText(c.note), cleanUrl = cleanCompetitorUrl(c.url);
    const name = nameText ? makeFact(nameText, nameText) : missingFact();
    const url = cleanUrl ? makeFact(cleanUrl, cleanUrl) : missingFact();
    const comparison = noteText ? makeFact(noteText, noteText) : missingFact();
    if (name.status === 'known' || url.status === 'known') rows.push({name, url, comparison});
  }
  return rows.slice(0, PROFILE_LIMITS.competitors);
}
/* GC5: 경쟁사 줄은 이름 · 주소 · 비교 메모 · 근거 문장 전체의 비밀값과 https 주소를 모두 검증한다 */
function knownCompetitorsOf(profile) {
  const out = [];
  for (const r of profile?.competitors || []) {
    if (!plainObject(r)) continue;
    try { if (C.hasSecret(JSON.stringify(r))) continue; } catch { continue; }
    const urlKnown = r.url?.status === 'known';
    const urlOk = urlKnown && typeof r.url.value === 'string' && !r.url.value.includes(CHECK) && !!safeHttpsUrl(r.url.value);
    if (urlKnown && !urlOk) continue;
    if (typeof r.url?.value === 'string' && r.url.value && !safeHttpsUrl(r.url.value)) continue;
    const nameKnown = r.name?.status === 'known';
    const nameOk = nameKnown && typeof r.name.value === 'string' && !r.name.value.includes(CHECK);
    if (!nameOk && !urlOk) continue;
    const compBad = r.comparison?.status === 'known' && (typeof r.comparison.value !== 'string' || r.comparison.value.includes(CHECK));
    out.push((!nameOk && nameKnown) || compBad
      ? {name: nameOk ? r.name : missingFact(), url: urlOk ? r.url : missingFact(), comparison: compBad ? missingFact() : (r.comparison || missingFact())}
      : r);
    if (out.length >= PROFILE_LIMITS.competitors) break;
  }
  return out;
}
/* GB5 · GB7 · GC5: 원클릭 · 부서 심사본의 사실은 원래 근거 문장째로 보존하되, 가격 행은 적용 상품 · 조건이 다르면 유지한다 */
function knownFactsOf(profile, field) {
  const seen = new Set(), out = [];
  for (const f of profile?.fields?.[field] || []) {
    if (!factSafe(f)) continue;
    const valKey = clean(f.value, 200);
    if (!valKey) continue;
    const key = field === 'pricing'
      ? JSON.stringify([valKey, clean(f.appliesTo?.value || '', 200), clean(f.rowTerms?.value || '', 200), f.sourceSnippet?.includes('|') ? clean(f.sourceSnippet, 300) : ''])
      : valKey;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
    if (out.length >= PROFILE_LIMITS.facts) break;
  }
  return out;
}
const authChanged = () => fail('AUTH_CHANGED');
/*
 * 정본 → 원클릭 심사본 → 부서 bizplan 순으로 칸마다 비어 있는 것만 보충한다.
 * 돌려주는 값: {at, profile, snap, departmentId, sources, fields, canon}. 셋 다 없으면 null.
 * 정본과 원클릭이 없으면 부서 결과(best)를 그대로 돌려준다(기존 계약 그대로).
 * current()가 거짓이 되면 자료 없음(null)과 구분하려고 AUTH_CHANGED를 던진다(GB1).
 */
async function resolveMergedPlan({userData, member, store, io = fs, departments, dept, current, departmentBest, canon: preloadedCanon} = {}) {
  const check = () => { if (typeof current === 'function' && !current()) throw authChanged(); };
  check();
  const ud = userData || userDataOf({store, member});
  const [canon, oneclick] = ud
    ? await Promise.all([preloadedCanon !== undefined ? preloadedCanon : readCanonFile(ud, member), oneclickPlan(ud, member, io)])
    : [preloadedCanon ?? null, null];
  check();
  let deptBest = departmentBest;
  if (deptBest === undefined) deptBest = ud ? await departmentPlan(ud, member, io, departments ? await Promise.resolve(departments).catch(() => null) : null) : null;
  check();
  // GB4: 업종 두 글자만 있어도 정본은 정본이다. 완성도 점수가 아니라 실제로 쓴 칸으로 본다
  const canonHas = canonHasAny(canon);
  if (!canonHas && !oneclick) {
    if (!deptBest) return null;
    const safeFacts = Object.fromEntries(FIELD_NAMES.map(name => {
      const picked = knownFactsOf(deptBest.profile, name);
      return [name, picked.length ? picked : [missingFact()]];
    }));
    const safeProfile = {version: 1, fields: safeFacts, competitors: knownCompetitorsOf(deptBest.profile)};
    return {...deptBest, profile: safeProfile, sources: {canon: false, oneclick: false, department: true},
      fields: Object.fromEntries(PLAN_FIELDS.map(f => [f, cleanFactList(safeFacts[f].filter(x => x.status === 'known').map(x => x.value))])), canon: canon || null};
  }
  const canonFields = canonHas ? canonProfileFields(canon) : {};
  const fields = {}, facts = {};
  const adopted = new Set();
  for (const name of FIELD_NAMES) {
    // C2: brandName이 비고 oneLiner만 적힌 경우 하위 심사본의 title 첫 항목으로 브랜드 이름을 먼저 보충한다
    if (name === 'title' && canonHas && !canonFieldList(canon.identity.brandName, {splitComma: false}).length) {
      const ownOne = canonFieldList(canon.identity.oneLiner, {splitComma: false});
      if (ownOne.length) {
        const fromOne = knownFactsOf(oneclick?.profile, 'title');
        const fromDept = fromOne.length ? [] : knownFactsOf(deptBest?.profile, 'title');
        const picked = fromOne.length ? fromOne : fromDept;
        if (picked.length) {
          adopted.add(fromOne.length ? oneclick : deptBest);
          const extra = factsOf(ownOne).filter(f => f.status === 'known' && f.value !== picked[0].value);
          fields.title = cleanFactList([picked[0].value, ...ownOne]);
          facts.title = [picked[0], ...extra].slice(0, PROFILE_LIMITS.facts);
          continue;
        }
      }
    }
    const own = (canonFields[name] || []).filter(Boolean);
    // GC5: 유효한 사실이 생성됐을 때만 하위 출처 보충을 건너뛴다
    if (own.length) {
      const ownFacts = name === 'pricing' ? pricingFactsOf(own) : factsOf(own);
      if (ownFacts.some(f => f.status === 'known')) {
        fields[name] = own;
        facts[name] = ownFacts;
        continue;
      }
    }
    const fromOne = knownFactsOf(oneclick?.profile, name);
    const fromDept = fromOne.length ? [] : knownFactsOf(deptBest?.profile, name);
    const picked = fromOne.length ? fromOne : fromDept;
    if (fromOne.length) adopted.add(oneclick);
    else if (fromDept.length) adopted.add(deptBest);
    fields[name] = cleanFactList(picked.map(f => f.value));
    facts[name] = picked.length ? picked : [missingFact()];
  }
  const canonComps = canonHas ? competitorsOf(canon) : [];
  const oneComps = canonComps.length ? [] : knownCompetitorsOf(oneclick?.profile);
  const deptComps = (canonComps.length || oneComps.length) ? [] : knownCompetitorsOf(deptBest?.profile);
  let competitors;
  if (canonComps.length) competitors = canonComps;
  else if (oneComps.length) { competitors = oneComps; adopted.add(oneclick); }
  else if (deptComps.length) { competitors = deptComps; adopted.add(deptBest); }
  else competitors = [];
  const profile = {version: 1, fields: Object.fromEntries(FIELD_NAMES.map(name => [name, facts[name]])), competitors};
  // GB8: snap과 부서 번호는 실제로 값을 채택한 출처 가운데 가장 최신의 것에서 함께 고른다.
  // 정본이 모든 칸을 채워 아래 출처를 하나도 쓰지 않았으면 예전처럼 부서 판(없으면 최신 판)을 출처 대조용으로 둔다
  const used = [oneclick, deptBest].filter(x => x && adopted.has(x)).sort((a, b) => b.at - a.at);
  const base = used[0] || deptBest || oneclick || null;
  // GB14: at는 실제로 값이나 snap을 채택한 출처의 시각만 모아서 고른다
  const at = Math.max(
    canonHas ? (canon.updatedAt || 0) : 0,
    oneclick && (adopted.has(oneclick) || base === oneclick) ? (oneclick.at || 0) : 0,
    deptBest && (adopted.has(deptBest) || base === deptBest) ? (deptBest.at || 0) : 0,
  );
  check();
  // GB5: 이미 구조화된 fields 배열은 쉼표로 다시 쪼개지 않고 정리 · 중복 제거만 한다
  return {at, profile, snap: base?.snap ?? null, departmentId: base?.departmentId ?? null,
    sources: {canon: canonHas, oneclick: !!oneclick, department: !!deptBest}, fields: Object.fromEntries(PLAN_FIELDS.map(f => [f, cleanFactList(fields[f])])), canon: canon || null};
}

// ───────────── 마크다운 ─────────────

const STAGE_LABEL = {idea: '아이디어', early: '초기 준비', operating: '운영 중', growth: '확장 단계', '': ''};
function canonToMarkdown(canon) {
  const c = canon || emptyCanon();
  const lines = [`# ${c.identity.brandName || '사업계획서 정본'}`, ''];
  if (c.identity.oneLiner) lines.push(c.identity.oneLiner, '');
  for (const section of SECTION_NAMES) {
    lines.push(`## ${SECTION_LABELS[section]}`, '');
    for (const field of Object.keys(SECTIONS[section])) {
      if (section === 'identity' && ['brandName', 'oneLiner'].includes(field)) continue;
      let v = c[section][field];
      if (field === 'stage') v = STAGE_LABEL[v] || '';
      if (field === 'visualKeywords') v = (v || []).join(', ');
      lines.push(`### ${LABELS[field]}`, '', v ? String(v) : CHECK, '');
    }
  }
  if (c.competitors.length) {
    lines.push('## 경쟁과 비교', '');
    for (const r of c.competitors) {
      const row = [r.name, cleanCompetitorUrl(r.url), r.note].filter(Boolean);
      if (row.length) lines.push(`- ${row.join(', ')}`);
    }
    lines.push('');
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

// ───────────── AI 제안 ─────────────

/*
 * 원문에 없는 숫자는 [확인 필요]로 바꾼다(실적 · 매출 · 후기 숫자를 지어내지 않는다).
 * GB6 · GB9 · GB10 · Carbon-B1: 식별자 내부 숫자(B2B · Web3 · 클래스101)는 건드리지 않고,
 * 전각 숫자 · 한글 수사 · 음수 부호 · 목표/예상/달성 여부 · 인접 지표 핵심어와 한정어를 함께 대조한다.
 */
const NUM_UNIT = '(?:퍼센트|프로|개월|천만원|백만원|만원|억원|조원|만명|천명|%|％|명|건|원|억|조|개|배|회|곳|년|점)';
const KO_BASE_UNIT = '(?:퍼센트|프로|개월|%|％|명|건|원|개|배|회|곳|년|점)';
const KO_D = '[일이삼사오육륙칠팔구]';
const KO_SCALED = `(?:${KO_D}?천(?:${KO_D}?백)?(?:${KO_D}?십)?${KO_D}?|${KO_D}?백(?:${KO_D}?십)?${KO_D}?|${KO_D}?십${KO_D}?)`;
const KO_G = `(?:${KO_SCALED}|${KO_D})`;
const KO_BIG = `(?:(?:${KO_G}조\\s*)?(?:${KO_G}?억\\s*)?(?:${KO_G}?만\\s*)(?:${KO_G})?|(?:${KO_G}조\\s*)?${KO_G}?억(?:\\s*${KO_G})?|${KO_G}조(?:\\s*${KO_G})?)`;
const KO_APPROX = '수(?:(?:십|백|천)(?:\\s*[만억조])?|[만억조])';
const KO_NATIVE_W = '(?:다섯|여섯|일곱|여덟|아홉|열|스무|스물|서른|마흔|쉰|예순|일흔|여든|아흔)';
const KO_SUFFIX = '(?:입니다|습니다|이었|였|이였|에서|으로|까지|부터|에게|보다|처럼|만큼|짜리|가량|정도|이상|이하|초과|미만|이내|넘게|넘는|가까|여|쯤|씩|대|간|차|은|는|이|가|을|를|의|도|만|에|로|와|과|라|야)';
const KO_END = `(?=(?:${KO_SUFFIX}(?:${KO_SUFFIX})?)?(?![가-힣A-Za-z0-9０-９_]))`;
const NUM_PATTERN = [
  `(?<![A-Za-z0-9０-９_])(?:(?<![\\d０-９A-Za-z_])[-−－])?[0-9０-９]+(?:[.,，．][0-9０-９]+)*\\s*${NUM_UNIT}(?![A-Za-z0-9０-９_])`,
  '(?:(?<![A-Za-z가-힣0-9０-９_])[-−－]?|(?<=[가-힣])[-−－])[0-9０-９]+(?:[.,，．][0-9０-９]+)*(?![A-Za-z0-9０-９_])',
  `(?<![가-힣A-Za-z0-9０-９_])(?:${KO_APPROX}|${KO_BIG}|${KO_SCALED})\\s*${KO_BASE_UNIT}${KO_END}`,
  `(?<![가-힣A-Za-z0-9０-９_])(?:${KO_APPROX}|${KO_G}억|${KO_SCALED}(?:조|만))${KO_END}`,
  `(?<![가-힣A-Za-z0-9０-９_])(?:${KO_NATIVE_W}\\s*(?:명|건|개|배|회|곳|년)|(?:한|두|세|네)\\s*(?:명|개|곳)|(?:한|두|세|네)\\s+건|(?:두|세|네)\\s*배|${KO_D}\\s*(?:개월|퍼센트|프로|년|배))${KO_END}`,
].join('|');
const NUM_RE = () => new RegExp(NUM_PATTERN, 'g');
const CLAUSE_BREAK = /[,.;；，、!?\r\n/·|()\[\]{}]+/;
const PARTICLE = /(?:입니다|습니다|했습니다|했다|한다|하는|됩니다|된다|되는|에서|으로|까지|부터|에게|보다|처럼|만큼|은|는|이|가|을|를|의|도|만|에|로|와|과)$/;
const KO_DIGIT_MAP = {일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9};
const KO_SMALL_MAP = {십: 10, 백: 100, 천: 1000};
const KO_BIG_MAP = {만: 1e4, 억: 1e8, 조: 1e12};
const KO_NATIVE_MAP = {한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 스무: 20, 스물: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90};
const UNIT_SCALE = {조원: [1e12, '원'], 억원: [1e8, '원'], 천만원: [1e7, '원'], 백만원: [1e6, '원'], 만원: [1e4, '원'], 만명: [1e4, '명'], 천명: [1e3, '명'], 퍼센트: [1, '%'], 프로: [1, '%'], '%': [1, '%'], 억: [1e8, '억'], 조: [1e12, '조']};
const GUARD_STOPWORDS = new Set(['및', '또는', '그리고', '또한', '하지만', '그러나', '이', '그', '저', '우리', '저희', '당사', '해당', '수', '약',
  '은', '는', '가', '을', '를', '의', '에', '로', '도', '만', '와', '과', '입니다', '습니다', '있다', '있는', '있습니다', '했습니다', '했다', '한다', '하는', '됩니다', '된다', '되는', '위한', '통한', '대한', '함께',
  'a', 'an', 'the', 'of', 'in', 'to', 'for', 'with', 'and', 'or']);
const STRICT_QUALIFIERS = new Set(['올해', '금년', '작년', '지난해', '전년', '내년', '최근', '현재', '누적', '연간', '월간', '주간', '일간', '매일', '매월', '매년', '분기', '반기', '월', '연', '주', '일',
  '유료', '무료', '신규', '기존', '재구매', '단독', '국내', '글로벌', '해외', '순', '총', '평균', '최대', '최소', '최고', '최저', '전체', '단일',
  '활성', '휴면', '이탈', '잔존', '유지', '해지', '환불', '취소', '반품', '체험', '대기', '성공', '실패', '증가', '감소', '상승', '하락', '성장', '축소', '이익', '손실', '순이익', '순손실', '영업이익', '영업손실', '흑자', '적자',
  '달성', '돌파', '실적', '기록', '완료', '수상', '목표', '예상', '전망', '추정', '예정']);
const NEG_PREFIX_RE = /^(?:비|미|불|무)[가-힣]+$/;
const MUST_KEEP_RE = /^(?:비|미|불|무)[가-힣]+$|^(?:휴면|이탈|해지|환불|취소|반품|실패|거절|감소|하락|축소|손실|순손실|영업손실|적자)$/;
const PRE_QUANT_ONLY_RE = /^(?:총|약|최대|최소|평균|전체|단일|월간|연간|주간|일간|올해|작년|지난해|누적|목표|예상|전망|월|연|주|일)$/;
const PRICE_TERMS = new Set(['가격', '요금', '요금제', '단가', '구독료', '이용료', '판매가', '비용', '수강료']);
const CONFLICT_METRIC_RE = /^(?:매출|수익|이익|손실|적자|흑자|주문|고객|회원|사용자|방문|후기|리뷰|평점|수상|투자|자금|예산|비용|원가|재구매율|전환율|성장률|점유율|직원|팀원|매장|지점|거래처|파트너|가입자|구독자|다운로드|판매|계약|문의|상담|예약|가격|단가|요금|구독료|이용료)$/;
const GOAL_RE = /(?:목표|계획|추진|지향|희망|기대)/;
const FORECAST_RE = /(?:예상|전망|추정|예정|잠정|가정|예측)/;
const ACTUAL_RE = /(?:달성|돌파|확보|기록|실적|완료|마감|누적|이미|실제)/;
const NEG_WORD_RE = /(?:손실|적자|마이너스|감소|하락|축소)/;
const foldFullwidth = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/．/g, '.').replace(/，/g, ',').replace(/[−－]/g, '-').replace(/％/g, '%');
function parseKoNum(s) {
  const t = s.replace(/\s+/g, '');
  if (!t || t.startsWith('수')) return null;
  if (Object.hasOwn(KO_NATIVE_MAP, t)) return KO_NATIVE_MAP[t];
  let total = 0, sec = 0, cur = 0, seen = false;
  for (const ch of t) {
    if (Object.hasOwn(KO_DIGIT_MAP, ch)) { cur = KO_DIGIT_MAP[ch]; seen = true; }
    else if (Object.hasOwn(KO_SMALL_MAP, ch)) { sec += (cur || 1) * KO_SMALL_MAP[ch]; cur = 0; seen = true; }
    else if (Object.hasOwn(KO_BIG_MAP, ch)) { total += (sec + cur || 1) * KO_BIG_MAP[ch]; sec = 0; cur = 0; seen = true; }
    else return null;
  }
  return seen ? total + sec + cur : null;
}
function parseNumericToken(raw) {
  const norm = foldFullwidth(raw).trim();
  const neg = norm.startsWith('-');
  const body = (neg ? norm.slice(1) : norm).trim();
  if (/^\d/.test(body)) {
    const um = new RegExp(`\\s*(${NUM_UNIT})$`).exec(body);
    const rawUnit = um ? um[1] : '';
    const [scale, unit] = UNIT_SCALE[rawUnit] || [1, rawUnit];
    const numStr = (um ? body.slice(0, um.index) : body).replaceAll(',', '');
    if ((numStr.match(/\./g) || []).length > 1) return {amount: 'dotted:' + numStr, unit, neg};
    const val = Number(numStr);
    if (!Number.isFinite(val)) return null;
    const scaled = scale === 1 ? val : Number((val * scale).toPrecision(12));
    return {amount: String(scaled), unit, neg};
  }
  const um = new RegExp(`\\s*(${KO_BASE_UNIT})$`).exec(body);
  const rawUnit = um ? um[1] : '';
  const unit = rawUnit === '퍼센트' || rawUnit === '프로' ? '%' : (rawUnit || (body.endsWith('조') ? '조' : body.endsWith('억') ? '억' : body.endsWith('만') ? '만' : ''));
  const numPart = um ? body.slice(0, um.index) : body;
  const val = parseKoNum(numPart);
  return {amount: val === null ? 'approx:' + numPart.replace(/\s+/g, '') : String(val), unit, neg};
}
function clauseBefore(text, index, prevEnd = 0) {
  const parts = text.slice(prevEnd, index).split(CLAUSE_BREAK);
  return (parts[parts.length - 1] || '').slice(-32).toLowerCase();
}
function clauseAfter(text, end, nextStart, hasBeforeWords = false) {
  const slice = text.slice(end, nextStart);
  if (nextStart < text.length && !CLAUSE_BREAK.test(slice)) {
    if (!hasBeforeWords || /^\s*(?:의|인|짜리|규모의|이상의|이하의)(?=\s|$)/.test(slice)) {
      return slice.split(/\s+(?:중|가운데|대비|보다|및|또는|그리고)(?=\s|$)/)[0].slice(0, 32).toLowerCase();
    }
    const m = /^\s*(?:[은는이가을를의도만에로])?\s*(목표|예상|전망|추정|예정|달성|돌파|확보|실적|기록|완료)(?![가-힣])/.exec(slice);
    return m ? m[1] : '';
  }
  return (slice.split(CLAUSE_BREAK)[0] || '').slice(0, 32).toLowerCase();
}
function metricWords(clause) {
  const words = [];
  for (const m of clause.matchAll(/[가-힣A-Za-z]+/g)) {
    const w = m[0];
    const stem = w.length > 1 ? w.replace(PARTICLE, '') : w;
    const norm = (stem || w).toLowerCase();
    if (norm && !GUARD_STOPWORDS.has(norm)) words.push(norm);
  }
  return words;
}
function wordMatches(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (PRICE_TERMS.has(a) && PRICE_TERMS.has(b)) return true;
  if (b.length >= 2) {
    const i = a.indexOf(b);
    if (i >= 0 && !(i > 0 && /^(?:비|미|불|무)/.test(a.slice(0, i)))) return true;
  }
  return false;
}
const claimHasWord = (claim, word) => claim.words.some(w => wordMatches(w, word));
function extractClaims(text) {
  const src = String(text || '');
  const matches = [...src.matchAll(NUM_RE())];
  return matches.map((m, idx) => {
    const prevEnd = idx > 0 ? matches[idx - 1].index + matches[idx - 1][0].length : 0;
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].index : src.length;
    const before = clauseBefore(src, m.index, prevEnd);
    const beforeWords = metricWords(before);
    const after = clauseAfter(src, m.index + m[0].length, nextStart, beforeWords.length > 0);
    const parsed = parseNumericToken(m[0]);
    const afterWords = metricWords(after);
    const words = [...beforeWords, ...afterWords];
    const joined = before + ' ' + after;
    const qualifiers = [...new Set(words.filter(w => STRICT_QUALIFIERS.has(w) || NEG_PREFIX_RE.test(w)))];
    const mustKeep = [...new Set(words.filter(w => MUST_KEEP_RE.test(w)))];
    const sign = (parsed?.neg || NEG_WORD_RE.test(joined)) ? -1 : 1;
    const goal = GOAL_RE.test(joined), forecast = FORECAST_RE.test(joined), actual = ACTUAL_RE.test(joined);
    const beforeNonQual = beforeWords.filter(w => !STRICT_QUALIFIERS.has(w) && !NEG_PREFIX_RE.test(w));
    const useAfter = !beforeWords.length || beforeWords.every(w => PRE_QUANT_ONLY_RE.test(w));
    const core = !useAfter ? (beforeNonQual[beforeNonQual.length - 1] || beforeWords[beforeWords.length - 1])
      : (afterWords.slice(0, 2).find(w => !STRICT_QUALIFIERS.has(w) && !NEG_PREFIX_RE.test(w)) || beforeWords[beforeWords.length - 1] || afterWords[0] || '');
    return {match: m, parsed, beforeWords, afterWords, words, qualifiers, mustKeep, sign, goal, forecast, actual, core};
  });
}
function claimMatches(src, cand) {
  if (!src.parsed || !cand.parsed) return false;
  if (src.parsed.amount !== cand.parsed.amount || src.parsed.unit !== cand.parsed.unit) return false;
  if (src.sign !== cand.sign) return false;
  if (src.goal && !src.actual && (!cand.goal || cand.actual || cand.forecast)) return false;
  if (src.forecast && !src.actual && (!cand.forecast || cand.actual || cand.goal)) return false;
  if (src.actual && (cand.goal || cand.forecast) && !cand.actual) return false;
  if ((!src.goal && cand.goal) || (!src.forecast && cand.forecast)) return false;
  if (!cand.qualifiers.every(q => claimHasWord(src, q))) return false;
  if (!src.mustKeep.every(w => claimHasWord(cand, w))) return false;
  // C1: 후행 단위 · 핵심어가 원문과 일치하면 선행 수식어 추가만으로 거절하지 않는다(예: 30대 직장인 → 바쁜 30대 직장인, 하루 5분 만에 → 단 5분 만에)
  const srcAfterCore = src.afterWords.slice(0, 2).filter(w => !STRICT_QUALIFIERS.has(w) && !NEG_PREFIX_RE.test(w));
  if (srcAfterCore.length && cand.afterWords.length && (!src.beforeWords.length || !CONFLICT_METRIC_RE.test(src.core))
    && srcAfterCore.every(w => cand.afterWords.some(cw => wordMatches(cw, w) || wordMatches(w, cw)))
    && !cand.beforeWords.some(w => CONFLICT_METRIC_RE.test(w) && !claimHasWord(src, w))) return true;
  if (!src.core) return !cand.core;
  if (!cand.core) return false;
  if (cand.beforeWords.length && !claimHasWord(src, cand.beforeWords[cand.beforeWords.length - 1])) return false;
  return cand.words.some(w => wordMatches(w, src.core) || wordMatches(src.core, w));
}
function guardNumbers(text, sourceText) {
  const srcClaims = extractClaims(sourceText);
  const input = String(text || '');
  const candClaims = extractClaims(input);
  if (!candClaims.length) return input;
  let out = '', pos = 0;
  for (const c of candClaims) {
    const start = c.match.index, end = start + c.match[0].length;
    out += input.slice(pos, start) + (srcClaims.some(s => claimMatches(s, c)) ? c.match[0] : CHECK);
    pos = end;
  }
  return (out + input.slice(pos)).replace(/\[확인 필요\](?:\s*\[확인 필요\])+/g, CHECK);
}
const proposalSchema = sections => ({type: 'object', additionalProperties: false, required: ['fields', 'questions'],
  properties: {
    fields: {type: 'object', additionalProperties: false, properties: Object.fromEntries(sections.flatMap(s => Object.keys(SECTIONS[s]).filter(f => f !== 'stage').map(f => [`${s}.${f}`, f === 'visualKeywords' ? {type: 'array', maxItems: 10, items: {type: 'string', maxLength: 30}} : {type: 'string', maxLength: SECTIONS[s][f] || 1000}])))},
    questions: {type: 'array', minItems: 2, maxItems: 3, items: {type: 'string', maxLength: 200}},
    notes: {type: 'array', maxItems: 6, items: {type: 'string', maxLength: 300}},
  }});
const RULES = ['한국어로 담백하게 씁니다. 가운뎃점과 줄표를 쓰지 않습니다.',
  '확인되지 않은 실적, 매출, 고객 수, 후기, 수상, 숫자는 절대 지어내지 않습니다. 모르는 사실은 [확인 필요]라고 씁니다.',
  '정본에 이미 적힌 사실을 바꾸거나 부풀리지 않습니다.',
  '확인 질문은 2개나 3개로, 사장님이 바로 답할 수 있는 구체적인 질문으로 씁니다.'];
function canonForPrompt(canon) {
  const out = {};
  for (const s of SECTION_NAMES) {
    out[s] = {};
    for (const f of Object.keys(SECTIONS[s])) { const v = canon[s][f]; if (hasAnyValue(v)) out[s][f] = v; }
  }
  if (canon.competitors.length) out.competitors = canon.competitors.map(r => ({name: r.name, note: r.note}));
  return JSON.stringify(out, null, 1);
}
function readProposal(value, canon, {onlyEmpty, sections}) {
  const fields = plainObject(value?.fields) ? value.fields : {};
  const source = canonUserText(canon);
  const proposal = {};
  let count = 0;
  for (const [key, raw] of Object.entries(fields)) {
    const [s, f] = key.split('.');
    if (!sections.includes(s) || !Object.hasOwn(SECTIONS[s] || {}, f) || f === 'stage') continue;
    if (onlyEmpty && hasAnyValue(canon[s][f])) continue;
    let v;
    try {
      if (f === 'visualKeywords') v = Array.isArray(raw) ? [...new Set(raw.map(x => {
        const guarded = guardNumbers(String(x ?? ''), source);
        const text = fieldText(guarded, 30, true);
        return guarded.includes(CHECK) && !text.includes(CHECK) ? CHECK : text;
      }).filter(Boolean))].slice(0, 10) : [];
      else {
        const guarded = guardNumbers(String(raw ?? ''), source);
        const max = SECTIONS[s][f];
        let text = fieldText(guarded, max, ['brandName', 'oneLiner', 'industry'].includes(f));
        // r7 GC11 · r8 GA7 · GA13: 길이 절단으로 [확인 필요]가 "[" · "[확" 등 반쪽으로 잘리거나 탈락하지 않고, 서로게이트 쌍을 깨지 않게 코드포인트 단위로 자른다
        const PARTIAL_CHECK_RE = /\s*\[(?:확(?:인(?:\s*필(?:요)?)?)?)?$/;
        if (guarded.includes(CHECK) && (!text.includes(CHECK) || PARTIAL_CHECK_RE.test(text))) {
          const head = text.replace(PARTIAL_CHECK_RE, '').trim();
          const kept = [...head].slice(0, Math.max(0, max - [...CHECK].length - 1)).join('').trim();
          text = kept ? `${kept} ${CHECK}` : CHECK;
        }
        v = text;
      }
    } catch { continue; }
    if (Array.isArray(v) ? !v.length : !v) continue;
    (proposal[s] ||= {})[f] = v;
    count++;
  }
  // GC9: 질문과 메모에도 개인정보 가림과 숫자 검증을 동일하게 적용한다
  const guardMeta = (raw, max) => {
    const s = String(raw ?? '');
    if (!s.trim() || C.hasSecret(s)) return '';
    try {
      const cleaned = fieldText(guardNumbers(scrub(s), source), max, true);
      return hasRealText(cleaned) ? cleaned : '';
    } catch { return ''; }
  };
  const questions = (Array.isArray(value?.questions) ? value.questions : []).map(q => guardMeta(q, 200)).filter(Boolean).slice(0, 3);
  while (questions.length < 2) questions.push(questions.length ? '이 사업을 처음 찾는 손님이 가장 먼저 알아야 할 것은 무엇인가요?' : '지금 가장 많이 팔리거나 반응이 좋은 상품은 무엇인가요?');
  const notes = (Array.isArray(value?.notes) ? value.notes : []).map(n => guardMeta(n, 300)).filter(Boolean).slice(0, 6);
  return {proposal, count, questions, notes};
}

// ───────────── 서비스 ─────────────

function nextRecordId(at, last) {
  const m = last ? /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(last) : null;
  const prev = m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : -Infinity;
  return new Date(Math.max(at, prev + 1000)).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-' + randomUUID();
}

function createSolioCanon({userData, getAuthState, noticeSource, openNotice, notifyDeadline, llm = null, getLlm = null, saveFile = null, bizplanPlace = null, onChanged = () => {}, now = Date.now, io = fs} = {}) {
  if (!userData || typeof userData !== 'string') throw new TypeError('userData required');
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState required');
  const root = path.join(path.resolve(userData), 'SolioCanon');
  const llmOf = () => (typeof getLlm === 'function' ? getLlm() : llm);
  const ping = () => { try { onChanged(); } catch { /* ignore */ } };

  const login = () => C.loginOf(getAuthState);
  const same = who => C.sameLogin(getAuthState, who);
  const dirOf = who => C.memberRoot(root, who.subjectHash);
  const lockOf = who => path.join(dirOf(who), '.canon.lock');
  // GC11 · GB1: 회원 · 세션별 진행 중 AI 상태, 마지막 오류, 동의 대기 중인 심사 임시 파일을 추적한다
  const runningMembers = new Map();
  const lastErrors = new Map();
  const pendingExports = new Map();
  const unlinkSafe = f => C.assertNotSymlink(f, {checkParentsUpTo: root}).then(() => fs.unlink(f)).catch(() => {});
  function clearPendingExports() {
    const files = [...pendingExports.values()];
    pendingExports.clear();
    for (const f of files) void unlinkSafe(f);
  }
  /* GA27 · Q24: 재시작 뒤 남은 오래된(10분 초과) 심사 임시 파일을 안전 경계 안에서 정리한다 */
  async function sweepStaleExports(who, keepFile = null) {
    const dir = dirOf(who);
    try {
      await C.assertNotSymlink(dir, {checkParentsUpTo: root});
      const names = (await fs.readdir(dir)).filter(n => EXPORT_FILE_RE.test(n));
      const active = new Set([...pendingExports.values(), ...(keepFile ? [keepFile] : [])]);
      const cutoff = Date.now() - EXPORT_STALE_MS;
      for (const n of names) {
        const full = path.join(dir, n);
        if (active.has(full)) continue;
        try {
          const st = await fs.lstat(full);
          if (!st.isSymbolicLink() && st.isFile() && st.mtimeMs < cutoff) await unlinkSafe(full);
        } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }
  let lastLoginKey = null;
  const sessionKeyOf = who => (who ? `${who.subjectHash}:${who.generation}` : null);
  function syncSession(who) {
    const key = sessionKeyOf(who);
    if (key !== lastLoginKey) {
      if (lastLoginKey !== null) { lastErrors.clear(); clearPendingExports(); }
      lastLoginKey = key;
    }
  }

  /* GB2 · GB17: 파일이 없을 때(ENOENT)만 버전 0 빈 정본이다. 상한 초과·손상·링크는 덮어쓰지 않고 그대로 멈춘다 */
  async function readCanon(who) {
    return (await readCanonAt(path.join(dirOf(who), 'canon.json'), root)) || emptyCanon();
  }
  async function listHistory(who) {
    let dir;
    try { ({dir} = await assertHistoryBoundary(root, dirOf(who))); }
    catch (e) { if (e?.code === 'ENOENT') return []; throw e; }
    try { return (await fs.readdir(dir)).filter(n => n.endsWith('.json') && RECORD_ID.test(n.slice(0, -5))).map(n => n.slice(0, -5)).sort().reverse(); }
    catch (e) { if (e?.code === 'ENOENT') return []; throw e; }
  }
  async function readHistoryRecord(who, id) {
    let dir;
    try { ({dir} = await assertHistoryBoundary(root, dirOf(who))); }
    catch (e) { if (e?.code === 'ENOENT') return null; throw e; }
    const file = path.join(dir, id + '.json');
    await C.assertNotSymlink(file, {checkParentsUpTo: root});
    let realDir, realFile;
    try { [realDir, realFile] = await Promise.all([fs.realpath(dir), fs.realpath(file)]); }
    catch (e) { if (e?.code === 'ENOENT') return null; throw e; }
    if (path.dirname(realFile) !== realDir) throw fail('UNSAFE_PATH');
    return C.readJsonSafe(file, null, {checkParentsUpTo: root});
  }
  async function historyView(who) {
    const out = [];
    for (const id of (await listHistory(who)).slice(0, HISTORY_MAX)) {
      const rec = await readHistoryRecord(who, id);
      const canon = reviveCanon(rec?.canon);
      if (!canon) continue;
      out.push({id, at: Number.isSafeInteger(rec.at) ? rec.at : 0, version: canon.version, source: canon.source.kind, brandName: canon.identity.brandName, percent: computeCanonReadiness(canon).percent});
    }
    return out;
  }
  const pruneHistory = who => pruneHistoryDir(root, dirOf(who));
  /* 쓰기 문: 락 안에서 버전을 보고, 바로 앞의 판을 이력에 남기고, 쓰기 직전에 로그인을 다시 본다 */
  async function mutate(who, expectedVersion, build) {
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) return {ok: false, code: 'VALUE'};
    return C.withFileLock(lockOf(who), async () => {
      if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
      const current = await readCanon(who);
      if (current.version !== expectedVersion) return {ok: false, code: 'VERSION_CONFLICT', canon: current, readiness: computeCanonReadiness(current)};
      const built = await build(current);
      if (built?.ok === false) return built;
      // GB5: 바뀐 것이 없으면 판 · 출처 · 이력을 건드리지 않고 쓰기를 건너뛴다
      if (built?.unchanged) return {ok: true, unchanged: true, canon: current, readiness: computeCanonReadiness(current), ...(built.extra || {})};
      const next = built.canon;
      next.version = current.version + 1;
      next.updatedAt = now();
      const body = JSON.stringify(next, null, 2) + '\n';
      if (Buffer.byteLength(body) > CANON_MAX_BYTES) return {ok: false, code: 'TOO_LARGE'};
      C.assertNoSecret(body);
      if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
      const checkpoint = () => same(who);
      let wroteHistoryFile = null;
      if (current.version > 0) {
        const last = (await listHistory(who))[0];
        let alreadyRecorded = false;
        if (last) {
          const prevRec = await readHistoryRecord(who, last);
          if (sameCanonSnapshot(reviveCanon(prevRec?.canon), current)) alreadyRecorded = true;
        }
        // GB10: listHistory · 직전 이력 확인 직후, 이력 파일 쓰기 직전에 세션을 다시 본다
        if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
        if (!alreadyRecorded) {
          const id = nextRecordId(now(), last);
          const histFile = path.join(dirOf(who), 'history', id + '.json');
          await C.writeJson(histFile, {v: 1, at: now(), canon: current}, root, {checkpoint});
          wroteHistoryFile = histFile;
        }
      }
      if (!same(who)) {
        if (wroteHistoryFile) await unlinkSafe(wroteHistoryFile);
        return {ok: false, code: 'AUTH_CHANGED'};
      }
      try {
        await C.writeJson(path.join(dirOf(who), 'canon.json'), next, root, {checkpoint});
      } catch (e) {
        if (wroteHistoryFile) await unlinkSafe(wroteHistoryFile);
        throw e;
      }
      // GB10: 이력을 쓰지 않은 첫 저장은 정리할 것이 없다
      if (current.version > 0) await pruneHistory(who).catch(() => {});
      return {ok: true, canon: next, readiness: computeCanonReadiness(next), ...(built.extra || {})};
    }, {rootBoundary: root});
  }
  async function authorized(work, {mutate: changes = false, action = false, sessionStamp, requireStamp = false} = {}) {
    const who = login();
    syncSession(who);
    if (!who) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    // GC1: 변경 · 실행 동작은 화면이 읽은 sessionStamp를 필수로 검증한다
    if ((requireStamp || sessionStamp !== undefined) && (typeof sessionStamp !== 'string' || !sessionStamp || sessionStamp !== C.sessionStampOf(who))) {
      return {ok: false, code: 'AUTH_CHANGED'};
    }
    if (action) lastErrors.delete(who.subjectHash);
    let result;
    try { result = await work(who); }
    catch (e) { result = {ok: false, code: ['SECRET_DETECTED', 'VALUE', 'URL', 'AUTH_CHANGED', 'LOCK_TIMEOUT', 'SYMLINK_FORBIDDEN', 'NOT_AVAILABLE', 'CANCELLED', 'UNSAFE_PATH', 'STORAGE', 'CORRUPT', 'TOO_LARGE'].includes(e?.code) ? e.code : 'STORAGE'}; }
    if (!same(who)) {
      lastErrors.delete(who.subjectHash);
      syncSession(login());
      return {ok: false, code: 'AUTH_CHANGED'};
    }
    if (action) {
      if (result?.ok) lastErrors.delete(who.subjectHash);
      else if (result?.code && result.code !== 'CANCELLED' && result.code !== 'AUTH_CHANGED') lastErrors.set(who.subjectHash, result.code);
    }
    if (changes && result?.ok && !result.unchanged) ping();
    return result;
  }

  /* 같은 회원의 최신 심사 읽기(원클릭 → 부서 가운데 최신). 약점 항목(△ · ✕)도 함께 */
  async function latestPlan(who, opts = {}) {
    const [one, dept] = await Promise.all([oneclickPlan(userData, who.id, io, opts), departmentPlan(userData, who.id, io, null, opts)]);
    return [one, dept].filter(Boolean).sort((a, b) => b.at - a.at)[0] || null;
  }
  function weakCriteriaOf(snap) {
    const sc = snap?.scores;
    if (!sc || !Array.isArray(sc.judges)) return [];
    const mark = {1: '✕', 2: '△', 3: '○'};
    const worst = new Map();
    for (const j of sc.judges) {
      if (j?.status !== 'ok' || !Array.isArray(j.scores)) continue;
      for (const s of j.scores) {
        if (!Number.isInteger(s?.score) || s.score > 2) continue;
        const raw = typeof s.crit === 'string' ? s.crit : String(s.crit ?? '');
        if (C.hasSecret(raw)) continue;
        const crit = clean(scrub(raw), 120);
        if (!crit || C.hasSecret(crit)) continue;
        worst.set(crit, Math.min(worst.get(crit) ?? 3, s.score));
      }
    }
    return [...worst].map(([crit, score]) => ({crit, label: crit, mark: mark[score], why: ''})).sort((a, b) => (a.mark === b.mark ? 0 : a.mark === '✕' ? -1 : 1)).slice(0, 12);
  }

  async function snapshot() {
    return authorized(async who => {
      const canon = await readCanon(who);
      await sweepStaleExports(who);
      let plan = null, planError = false;
      try { plan = await latestPlan(who, {importable: true}); } catch { planError = true; }
      const r = computeCanonReadiness(canon);
      return {ok: true, canon, expectedVersion: canon.version, sessionStamp: C.sessionStampOf(who), readiness: {...r, score: r.percent}, history: await historyView(who),
        bizplanAvailable: !!plan, planError, running: runningMembers.has(sessionKeyOf(who)), lastError: lastErrors.get(who.subjectHash) || null,
        weakCriteria: weakCriteriaOf(plan?.snap), plan: plan ? {source: plan.departmentId === 'oneclick' ? 'oneclick' : 'department', at: plan.at} : null,
        ai: describeAi()};
    });
  }
  // 화면의 초안이나 다른 회원의 경로를 받지 않고, 현재 로그인 회차에 저장된 두 칸만 읽는다.
  async function compareNotice(input) {
    if (!plainObject(input) || Object.keys(input).length !== 3 ||
        !['text', 'expectedVersion', 'sessionStamp'].every(k => Object.hasOwn(input, k))) return {ok: false, code: 'VALUE'};
    const {text, expectedVersion, sessionStamp} = input;
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || typeof text !== 'string' || text.length > 20000) {
      return {ok: false, code: 'VALUE'};
    }
    return authorized(async who => {
      const saved = await readCanon(who);
      if (saved.version !== expectedVersion) return {ok: false, code: 'VERSION_CONFLICT'};
      const result = comparePlanText({industry: saved.identity.industry, products: saved.essence.products}, text);
      return result.ok ? {...result, expectedVersion, sessionStamp} : result;
    }, {sessionStamp, requireStamp: true});
  }
  function describeAi() {
    const l = llmOf();
    try { return l?.describe ? l.describe() : {mode: l ? 'unknown' : 'none'}; } catch { return {mode: 'none'}; }
  }
  async function save({canon, expectedVersion, sourceKind, sessionStamp} = {}) {
    return authorized(async who => {
      if (!plainObject(canon)) return {ok: false, code: 'VALUE'};
      if (sourceKind !== undefined && (typeof sourceKind !== 'string' || !SOURCE_KINDS.includes(sourceKind))) return {ok: false, code: 'VALUE'};
      return mutate(who, expectedVersion, current => {
        const next = normalizeCanon(canon, current);
        const sourceChanged = sourceKind !== undefined && sourceKind !== current.source.kind;
        // GB9: 내용과 명시 출처가 그대로면 버전과 이력을 건드리지 않는다
        if (canonContentEqual(next, current) && !sourceChanged) return {unchanged: true};
        // GB11: 수동으로 바꾼 칸만 importedFields에서 뺀다
        const keptImp = (current.source?.importedFields || []).filter(key => {
          const [s, f] = key.split('.');
          return JSON.stringify(next[s]?.[f]) === JSON.stringify(current[s]?.[f]);
        });
        next.source = {...current.source, kind: sourceKind !== undefined ? sourceKind : (current.source.kind === 'imported' ? 'imported' : 'manual'), importedFields: keptImp};
        return {canon: next};
      });
    }, {mutate: true, action: true, sessionStamp, requireStamp: true});
  }
  async function importBizplan({mode = 'fill-empty', expectedVersion, sessionStamp} = {}) {
    if (!['fill-empty', 'overwrite'].includes(mode)) return {ok: false, code: 'VALUE'};
    return authorized(async who => {
      const plan = await latestPlan(who, {importable: true});
      if (!plan) return {ok: false, code: 'NO_PLAN'};
      if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
      // GC9 · GB6 · GC7: 한 줄 칸(industry)은 세미콜론으로 잇고, 가격은 적용 상품 유무와 관계없이 거래 조건을 보존한다
      const k = (f, sep = '\n') => knownOf(plan.profile, f).join(sep);
      const pricingLines = pricingLinesOf(plan.profile).join('\n');
      const incoming = {identity: {brandName: knownOf(plan.profile, 'title')[0] || '', oneLiner: knownOf(plan.profile, 'overview')[0] || '', industry: k('industry', '; ')},
        essence: {products: k('products'), pricing: pricingLines, differentiators: k('differentiators')},
        audience: {targetCustomers: k('targetCustomers')}, taste: {voiceTone: k('tone')}};
      const comp = knownCompetitorsOf(plan.profile).map(r => ({name: r.name?.status === 'known' ? r.name.value : '', url: r.url?.status === 'known' ? r.url.value : '', note: r.comparison?.status === 'known' ? r.comparison.value : ''}));
      const weakCriteria = weakCriteriaOf(plan.snap);
      return mutate(who, expectedVersion, current => {
        const patch = {}, changed = [], warnings = [];
        for (const [s, fields] of Object.entries(incoming)) {
          for (const [f, v] of Object.entries(fields)) {
            if (!v || C.hasSecret(v)) continue;
            // GB3: 빈 칸 채우기는 실제 공란만 채운다(무료 같은 짧은 값도 회원이 쓴 값이다)
            if (mode === 'fill-empty' && hasAnyValue(current[s][f])) continue;
            (patch[s] ||= {})[f] = v;
            changed.push(`${s}.${f}`);
          }
        }
        const hasComp = current.competitors.some(c => hasAnyValue(c?.name) || hasAnyValue(c?.url) || hasAnyValue(c?.note));
        let skippedLongUrls = 0;
        if (comp.length && (mode === 'overwrite' || !hasComp)) {
          const rows = [];
          for (const r of comp.slice(0, 8)) {
            const rawUrl = typeof r.url === 'string' ? r.url.trim() : '';
            let url = '';
            if (rawUrl && safeHttpsUrl(rawUrl)) {
              if (rawUrl.length <= COMPETITOR_URL_MAX) url = cleanCompetitorUrl(rawUrl);
              else skippedLongUrls++;
            }
            const name = r.name, note = r.note;
            if (name || url || note) rows.push({name, url, note});
          }
          if (skippedLongUrls) warnings.push(`512자를 넘는 경쟁사 주소 ${skippedLongUrls}건은 제외했습니다.`);
          if (rows.length) { patch.competitors = rows; changed.push('competitors'); }
        }
        const next = normalizeCanon(patch, current);
        const really = changed.filter(key => key === 'competitors' ? JSON.stringify(next.competitors) !== JSON.stringify(current.competitors)
          : JSON.stringify(next[key.split('.')[0]][key.split('.')[1]]) !== JSON.stringify(current[key.split('.')[0]][key.split('.')[1]]));
        const source = plan.departmentId === 'oneclick' ? 'oneclick' : 'department';
        const warnExtra = warnings.length ? {warnings, notice: warnings[0]} : {};
        if (!really.length) return {unchanged: true, extra: {changed: [], imported: {fields: [], source, mode, ...(skippedLongUrls ? {skippedLongUrls} : {})}, weakCriteria, ...warnExtra}};
        const importedFields = [...new Set([...(current.source?.importedFields || []), ...really.filter(key => key !== 'competitors')])];
        next.source = {kind: 'imported', bizplanReadId: typeof plan.snap?.read?.id === 'string' ? plan.snap.read.id.slice(0, 120) : null, importedAt: now(), importedFields};
        return {canon: next, extra: {changed: really, imported: {fields: really, source, mode, ...(skippedLongUrls ? {skippedLongUrls} : {})}, weakCriteria, ...warnExtra}};
      });
    }, {mutate: true, action: true, sessionStamp, requireStamp: true});
  }
  async function revert({historyId, expectedVersion, sessionStamp} = {}) {
    if (typeof historyId !== 'string' || !RECORD_ID.test(historyId)) return {ok: false, code: 'VALUE'};
    return authorized(async who => {
      return mutate(who, expectedVersion, async () => {
        const rec = await readHistoryRecord(who, historyId);
        const old = reviveCanon(rec?.canon);
        if (!old) return {ok: false, code: 'NOT_FOUND'};
        return {canon: old};
      });
    }, {mutate: true, action: true, sessionStamp, requireStamp: true});
  }
  async function propose(who, {expectedVersion, sections, onlyEmpty, purpose, draft = null}) {
    const stored = await readCanon(who);
    if (Number.isSafeInteger(expectedVersion) && stored.version !== expectedVersion) return {ok: false, code: 'VERSION_CONFLICT', canon: stored, readiness: computeCanonReadiness(stored)};
    // GB3: 아직 저장하지 않은 입력(draft)을 메모리에서만 얹는다. canon.json은 쓰지 않는다
    let canon = stored;
    if (draft !== null && draft !== undefined) {
      if (!plainObject(draft)) return {ok: false, code: 'VALUE'};
      canon = normalizeCanon(draft, stored);
      canon.version = stored.version;
    }
    // GC3: 초안(onlyEmpty)에서 stage를 뺀 모든 편집 칸이 이미 채워졌으면 AI를 부르지 않고 바로 돌려준다
    if (onlyEmpty && !sections.some(s => Object.keys(SECTIONS[s]).some(f => f !== 'stage' && !hasAnyValue(canon[s][f])))) {
      return {ok: true, expectedVersion: canon.version, proposal: {}, suggestions: [], fields: {}, questions: [], notes: [], count: 0, weakCriteria: [], provider: null, mode: null};
    }
    const l = llmOf();
    if (!l || typeof l.runJson !== 'function') return {ok: false, code: 'NO_AI'};
    const runKey = sessionKeyOf(who);
    const prevRun = runningMembers.get(runKey) || 0;
    runningMembers.set(runKey, prevRun + 1);
    if (prevRun === 0) ping();
    try {
      const plan = purpose === 'strengthen' ? await latestPlan(who).catch(() => null) : null;
      const weak = weakCriteriaOf(plan?.snap);
      const missing = computeCanonReadiness(canon).missingFields.filter(m => sections.includes(m.section)).map(m => `${SECTION_LABELS[m.section]} / ${m.label}`);
      const task = purpose === 'guide'
        ? '아래 사업계획서 정본에서 비어 있는 칸의 초안을 제안합니다. 이미 채운 칸은 돌려주지 않습니다.'
        : `아래 사업계획서 정본의 ${sections.map(s => SECTION_LABELS[s]).join(', ')} 부분을 더 탄탄하게 다듬은 문안을 제안합니다. 약하거나 빈 칸을 우선합니다.`;
      const prompt = [task, '', '규칙:', ...RULES.map(r => '- ' + r), '',
        'fields의 열쇠는 "섹션.칸" 꼴입니다(예: essence.problem). 제안할 칸만 넣습니다.',
        missing.length ? '비어 있거나 약한 칸: ' + missing.join(', ') : '',
        weak.length ? '최근 심사에서 약했던 항목: ' + weak.map(w => `${w.mark} ${w.crit}`).join(', ') : '',
        '', '사업계획서 정본(JSON):', canonForPrompt(canon)].filter(x => x !== null).join('\n');
      C.assertNoSecret(prompt);
      const res = await l.runJson({purpose: purpose === 'guide' ? 'canon-guide' : 'canon-strengthen', prompt, schema: proposalSchema(sections), isCurrent: () => same(who)});
      if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
      if (!res?.ok) return {ok: false, code: res?.code || 'AI'};
      const out = readProposal(res.value, canon, {onlyEmpty, sections});
      return {ok: true, expectedVersion: canon.version, ...out, suggestions: out.proposal, weakCriteria: weak, provider: res.provider || null, mode: res.mode || null,
        notice: '확인되지 않은 실적이나 숫자는 지어내지 않고 확인 칸으로 비워 둡니다.'};
    } finally {
      const left = (runningMembers.get(runKey) || 1) - 1;
      if (left <= 0) runningMembers.delete(runKey);
      else runningMembers.set(runKey, left);
      if (left <= 0) ping();
    }
  }
  async function guideDraft({expectedVersion, draft = null, sessionStamp} = {}) {
    return authorized(who => propose(who, {expectedVersion, sections: [...SECTION_NAMES], onlyEmpty: true, purpose: 'guide', draft}), {action: true, sessionStamp, requireStamp: true});
  }
  async function strengthen({section = 'all', expectedVersion, sessionStamp} = {}) {
    if (section !== 'all' && !SECTION_NAMES.includes(section)) return {ok: false, code: 'VALUE'};
    return authorized(who => propose(who, {expectedVersion, sections: section === 'all' ? [...SECTION_NAMES] : [section], onlyEmpty: false, purpose: 'strengthen'}), {action: true, sessionStamp, requireStamp: true});
  }
  async function exportMarkdown({sessionStamp} = {}) {
    return authorized(async who => {
      const canon = await readCanon(who);
      if (typeof saveFile !== 'function') return {ok: false, code: 'NOT_AVAILABLE'};
      const {saveText} = require('./office-feature-files.cjs');
      const name = clean(canon.identity.brandName, 40).replace(/[\\/:*?"<>|]/g, '') || '사업계획서';
      const text = canonToMarkdown(canon);
      C.assertNoSecret(text);
      return saveText({saveFile, current: () => same(who)}, {defaultName: `${name}_정본.md`, name: 'Markdown', extensions: ['md'], text});
    }, {action: true, sessionStamp});
  }
  async function sendToBizplan({sessionStamp} = {}) {
    return authorized(async who => {
      if (typeof bizplanPlace !== 'function') return {ok: false, code: 'NOT_AVAILABLE'};
      const canon = await readCanon(who);
      // GB12: 완성도 점수가 아니라 실제로 채운 칸/경쟁사 유무로 빈 정본을 판정한다
      if (!canonHasAny(canon)) return {ok: false, code: 'EMPTY'};
      // GB1 · GB11 · GA27: 요청마다 고유 임시 파일을 만들고, 심사기가 동의 대기 · 비동기 심사로 읽을 수 있게 성공 시 회원 칸에 유지했다가 다음 호출 · 계정 전환 · 만료 정리 때 지운다
      const file = path.join(dirOf(who), `export-for-review-${randomUUID()}.md`);
      const text = canonToMarkdown(canon);
      C.assertNoSecret(text);
      if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
      let res, keep = false;
      try {
        await C.atomicWriteFile(file, text, {mode: 0o600, rootBoundary: root});
        if (!same(who)) return {ok: false, code: 'AUTH_CHANGED'};
        res = await bizplanPlace({synk_user_id: who.id, sessionGeneration: who.generation}, [file]);
        keep = res?.ok === true && same(who);
      } finally {
        if (keep) {
          const prev = pendingExports.get(who.subjectHash);
          pendingExports.set(who.subjectHash, file);
          if (prev && prev !== file) await unlinkSafe(prev);
        } else {
          await unlinkSafe(file);
        }
      }
      await sweepStaleExports(who, keep ? file : null);
      // 경로는 본체에만 둔다
      return res && typeof res === 'object' ? Object.fromEntries(Object.entries(res).filter(([k]) => ['ok', 'code', 'ask', 'reconsent'].includes(k))) : {ok: false, code: 'NOT_AVAILABLE'};
    }, {action: true, sessionStamp, requireStamp: true});
  }
  /* 디자인실 · MCP용 확장 브리프(현재 로그인 회원) */
  /* GB1: 세션 확인 함수를 받아 통합 계획 읽기 내내 본다. 세션이 바뀌면 자료 없음(null)이 아니라 AUTH_CHANGED를 던진다 */
  async function brief({isCurrent = null} = {}) {
    const who = login();
    if (!who) return null;
    const current = () => same(who) && (typeof isCurrent !== 'function' || !!isCurrent());
    return canonicalDesignBrief({userData, member: who.id, current});
  }
  function accountChanged() {
    lastErrors.clear();
    clearPendingExports();
    lastLoginKey = null;
  }
  const board = require('./solio-notice-board.cjs').createNoticeBoard({
    authorized, same, root, dirOf, lockOf, readCanon, now,
    source:noticeSource, openExternal:openNotice, notify:notifyDeadline,
  });
  return {...board, snapshot, compareNotice, save, importBizplan, guideDraft, strengthen, revert, exportMarkdown, sendToBizplan, brief, accountChanged, root};
}

/* 디자인실 · 외부 MCP용 확장 브리프: 5필드 + 정본의 나머지 칸. 정본이 비어도 원클릭 · 부서 계획서로 보충한다 */
async function canonicalDesignBrief(ctx = {}) {
  const userData = ctx.userData || userDataOf(ctx);
  const member = ctx.member;
  const current = typeof ctx.current === 'function' ? ctx.current : null;
  const check = () => { if (current && !current()) throw authChanged(); };
  check();
  // GC10: 정본은 한 번만 읽어 resolveMergedPlan과 브리프가 같은 원자 스냅샷을 쓰게 한다
  const canonRead = userData ? await readCanonFile(userData, member) : null;
  check();
  let merged = null;
  try { merged = await resolveMergedPlan({userData, member, store: ctx.store, io: ctx.io || fs, departments: ctx.departments, current: current || undefined, canon: canonRead}); }
  catch (e) { if (CANON_READ_ERRORS.has(e?.code)) throw e; merged = null; }
  check();
  const canon = canonRead || emptyCanon();
  const r = computeCanonReadiness(canon);
  const canonHas = canonHasAny(canon);
  const f = merged?.fields || Object.fromEntries(PLAN_FIELDS.map(k => [k, []]));
  // GB5 · GB7 · GB8 · GB9 · GC8 · GC6 · C2 · C3 · GC10: 하위 계획서 구조화 사실 보충 및 이름·URL·가격·브랜드 일관성 유지
  const fromProfile = field => cleanFactList(knownOf(merged?.profile, field));
  const canonOverview = canonFieldList(canon.identity.oneLiner, {splitComma: false});
  const overview = canonOverview.length ? canonOverview : fromProfile('overview');
  const pricingList = pricingLinesOf(merged?.profile).slice(0, 6);
  const toneList = fromProfile('tone');
  const canonTone = canonFieldList(canon.taste.voiceTone, {splitComma: false});
  const textField = v => confirmedText(v);
  const pricing = textField(canon.essence.pricing) || pricingList.join(', ');
  const voiceTone = textField(canon.taste.voiceTone) || toneList.join(', ');
  const oneLiner = textField(canon.identity.oneLiner) || overview[0] || '';
  const fallbackTitle = (merged?.profile?.fields?.title || []).find(x => factSafe(x) && !canonOverview.includes(x.value))?.value || '';
  const brandName = textField(canon.identity.brandName) || clean(fallbackTitle, 80);
  const canonCompsAll = canon.competitors
    .filter(c => !C.hasSecret(c?.name || '') && !C.hasSecret(c?.url || '') && !C.hasSecret(c?.note || ''))
    .map(c => ({name: textField(c.name), url: cleanCompetitorUrl(c.url), note: textField(c.note)}));
  const canonNamedComps = canonCompsAll.filter(c => c.name || c.url);
  const fallbackComps = knownCompetitorsOf(merged?.profile).map(c => ({name: c?.name?.status === 'known' ? clean(c.name.value, 80) : '',
    url: c?.url?.status === 'known' ? cleanCompetitorUrl(c.url.value) : '', note: c?.comparison?.status === 'known' ? clean(c.comparison.value, 200) : ''}))
    .filter(c => (c.name || c.url) && !C.hasSecret(c.name + ' ' + c.url + ' ' + c.note)).slice(0, 8);
  const competitors = canonNamedComps.length ? canonNamedComps : (fallbackComps.length ? fallbackComps : canonCompsAll.filter(c => c.note));
  const out = {ready: !!merged?.profile || canonHas, title: f.title || [], industry: f.industry || [], targetCustomers: f.targetCustomers || [], differentiators: f.differentiators || [], products: f.products || [],
    canonReady: canonHas, completeness: r.percent, version: canon.version, brandName, oneLiner, overview, stage: canon.identity.stage,
    problem: textField(canon.essence.problem), solution: textField(canon.essence.solution), pricing, proof: textField(canon.essence.proof),
    conversionGoal: textField(canon.audience.conversionGoal), channels: textField(canon.audience.channels), customerPain: textField(canon.audience.customerPain),
    brandMood: textField(canon.taste.brandMood), voiceTone, tone: canonTone.length ? canonTone : toneList, visualKeywords: canon.taste.visualKeywords.filter(x => hasAnyValue(x) && !x.includes(CHECK)), avoidStyle: textField(canon.taste.avoidStyle),
    avoidColors: textField(canon.taste.avoidColors), referenceNotes: textField(canon.taste.referenceNotes), competitors,
    sources: merged?.sources || {canon: false, oneclick: false, department: false}};
  check();
  return out;
}

/* GB2 · GB10 · GB15: 회원 칸에서 history까지 링크 · 정션이 없고 실제 경로가 회원 칸 안인지 본다 */
async function assertHistoryBoundary(root, memberDir) {
  const base = path.resolve(root);
  const member = path.resolve(memberDir);
  const dir = path.join(member, 'history');
  const rel = path.relative(base, dir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw fail('UNSAFE_PATH');
  await C.assertNotSymlink(dir, {checkParentsUpTo: base});
  const dirStat = await fs.lstat(dir, {bigint: true});
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) throw fail('UNSAFE_PATH');
  const [realBase, realMember, realDir] = await Promise.all([fs.realpath(base), fs.realpath(member), fs.realpath(dir)]);
  const realRel = path.relative(realBase, realDir);
  if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel) || path.relative(realMember, realDir) !== 'history') throw fail('UNSAFE_PATH');
  return {base, dir, dirStat};
}
/* 시험 · 점검용: 회원 칸 하나의 이력 정리(경계 · 디렉터리 동일성 재검증 포함, GB15) */
async function pruneHistoryDir(root, memberDir) {
  const {base, dir, dirStat: initStat} = await assertHistoryBoundary(root, memberDir);
  const names = (await fs.readdir(dir)).filter(n => n.endsWith('.json') && RECORD_ID.test(n.slice(0, -5))).map(n => n.slice(0, -5)).sort().reverse();
  let total = 0;
  for (const [i, id] of names.entries()) {
    const file = path.join(dir, id + '.json');
    let st;
    try { st = await fs.lstat(file); } catch { continue; }
    if (st.isSymbolicLink() || !st.isFile()) continue;
    total += st.size;
    if (i >= HISTORY_MAX || total > HISTORY_MAX_BYTES) {
      await C.assertNotSymlink(file, {checkParentsUpTo: base});
      const curDir = await fs.lstat(dir, {bigint: true});
      if (curDir.isSymbolicLink() || !curDir.isDirectory() || curDir.dev !== initStat.dev || curDir.ino !== initStat.ino) throw fail('UNSAFE_PATH');
      let curFile;
      try { curFile = await fs.lstat(file); } catch (e) { if (e?.code === 'ENOENT') continue; throw e; }
      if (curFile.isSymbolicLink() || !curFile.isFile()) continue;
      await fs.unlink(file).catch(e => { if (e?.code !== 'ENOENT') throw e; });
    }
  }
}

module.exports = {createSolioCanon, emptyCanon, normalizeCanon, reviveCanon, computeCanonReadiness, canonFieldList, cleanFactList, canonPlanFields, resolveMergedPlan, canonicalDesignBrief,
  canonToMarkdown, guardNumbers, readCanonFile, userDataOf, hasAnyValue, canonHasAny, canonUserText, pruneHistoryDir, assertHistoryBoundary, SECTIONS, LABELS, SECTION_LABELS, STAGES, SOURCE_KINDS, CHECK, PLAN_FIELDS, CANON_MAX_BYTES};
