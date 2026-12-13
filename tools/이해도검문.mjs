#!/usr/bin/env node
// 이해도 검문(2026-12-10) — 마스터 설계 7-2절 「작업 이해도」 착수 전 게이트.
//
// 워커를 투입하기 전에 기획 장(마크다운) 또는 JSON 스펙이 「무엇을 · 어디를 · 어떻게 확인하나」를 기계로 확인할 수 있을 만큼 구체적인지 잰다.
//   ① 실존(가중 0.45): 대상 파일이 저장소 안의 실제 파일인지(.. · 폴더 · 저장소 밖은 0점), 새로 만들 파일은 저장소 안 · 기존 파일과 겹치지 않는지,
//      요구 심볼(함수 · 클래스 · export · Python def)이 주석을 걷어 낸 코드에 실제로 있는지(새 파일에 둘 심볼은 「새로 만듦」).
//   ② 금지선(위반이면 즉시 0점): ElevenLabs · Lyria 음악, 외부 TTS 실사 배우 연기, 장기 하드웨어(frozen_drop), 서명 승인 없는 성역 수정.
//      「… 금지」처럼 지킨다고 적은 절만 빼고 실제 사용 지시 절은 잡는다(줄 통째로 버리지 않는다).
//   ③ 완료 조건 구체성(가중 0.40): 실제로 돌릴 명령(node --test <파일> 등)과 통과 기준(fail 0 · exit 0 등)이 있는지.
//      명령이 가리키는 시험 파일이 없고 새로 만들 파일도 아니면 그 명령은 0점이고 검문 전체가 기준 미만으로 막힌다.
//   ④ 요약 명료성(가중 0.15): 요약이 대상 파일이나 심볼을 짚는지, 금지 무늬가 올바른 정규식인지.
// comprehension_preflight_score(소수 4자리) < 0.8500이면 COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD로 끝 코드 2(워커 투입 차단).
//
//   node tools/이해도검문.mjs <스펙.json|기획장.md> [--저장소 <경로>] [--json]
//   스펙 JSON: { targetFiles, newFiles?, requiredSymbols: ["파일#이름" | { file, name }], forbiddenPatterns, verificationCommands, summary,
//                touchesSanctuary, ownerApproval?: 서명 승인 기록 | ownerApprovalFile?: 경로 }
//   성역 승인 기록: { kind: 'sanctuary_change_approval', spec_sha256, sanctuary_files(정렬), approved_by, signature }
//     signature = HMAC-SHA256(승인 키, 정규 JSON(signature 뺀 기록)). 승인 키는 SYNK_OWNER_APPROVAL_KEY 또는 ~/SYNK_보안/오리진/owner_approval.key.
//   마크다운은 ```json 스펙 블록이 있으면 그것을(깨졌으면 INVALID_SPEC_JSON으로 막는다), 없으면 본문의 `경로` · `파일#심볼` · `node …` 명령을 읽는다.
// 끝 코드: 0 통과 · 2 차단(점수 미달 · 금지선 · 쓰는 법) · 1 오류.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readJsonSafeSync, sha256Hex as sha256, stripUtf8Bom } from './lib/cortex-common.mjs';
import { runNativeCommandSync, nativeResult } from './lib/cortex-native-bridge.mjs';
import syntax from './lib/cortex-syntax.cjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

export const THRESHOLD = 0.85;
export const WEIGHTS = Object.freeze({ existence: 0.45, verification: 0.40, clarity: 0.15 });
export const BELOW = 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD';
export const INVALID_SPEC_JSON = 'INVALID_SPEC_JSON';
export const APPROVAL_REQUIRED = 'APPROVAL_REQUIRED';

const round4 = (x) => Math.round((x + Number.EPSILON) * 10000) / 10000;
/** 저장소 상대 경로 정규화 — 공백 · 역슬래시 · 중간 './' · 중복 '/'를 접는다. 저장소 밖('..')은 그대로 남겨 검사에서 거절한다. */
const norm = (p) => {
  const raw = String(p ?? '').trim().replace(/\\/g, '/');
  if (!raw) return '';
  const n = path.posix.normalize(raw).replace(/\/+$/, '');
  return n === '.' ? '' : n;
};
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const canonical = (v) => {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
};

async function sanctuaryCheck() {
  const m = await import(pathToFileURL(path.join(REPO, 'packages', 'origin-kernel', 'src', 'board-bridge.mjs')).href);
  return m.isSanctuaryPath;
}

// ── 경로 ──

const realOf = (p) => fs.realpathSync.native(p);
const inside = (root, p) => { const r = path.relative(root, p); return r === '' || (!r.startsWith(`..${path.sep}`) && r !== '..' && !path.isAbsolute(r)); };
/**
 * GF1 — 저장소 뿌리와 대상(없으면 있는 가장 가까운 조상)의 realpath, 중간 조각의 lstat을 보아 링크 · 정션이 저장소 밖을 가리키면 true.
 * 풀 수 없는 경로(끊긴 링크 등)도 true(Fail-Closed).
 */
function linkEscapes(root, abs) {
  let realRoot;
  try { realRoot = realOf(root); } catch { return true; }
  let probe = abs;
  for (;;) {
    let lst = null;
    try { lst = fs.lstatSync(probe); } catch { lst = null; }
    if (lst) break;
    if (probe === root || path.dirname(probe) === probe) return true;
    probe = path.dirname(probe);
  }
  for (let d = probe; ; d = path.dirname(d)) {
    let lst;
    try { lst = fs.lstatSync(d); } catch { return true; }
    if (lst.isSymbolicLink()) { try { if (!inside(realRoot, realOf(d))) return true; } catch { return true; } }
    if (d === root || path.dirname(d) === d) break;
  }
  try { return !inside(realRoot, realOf(probe)); } catch { return true; }
}

/**
 * 저장소 안 경로인가 — 돌려줌 { ok, rel, abs, why }. rel이 ''(저장소 뿌리)이거나 '..'로 시작하거나 절대 경로면 거절한다.
 * 기존 파일은 statSync().isFile()이어야 한다(mustBeFile).
 */
export function repoPathCheck(repo, p, { mustExistAsFile = false } = {}) {
  const n = norm(p);
  if (!n) return { ok: false, rel: n, why: '빈 경로' };
  if (path.isAbsolute(n) || /^[A-Za-z]:/.test(n)) return { ok: false, rel: n, why: '절대 경로' };
  const root = path.resolve(repo);
  const abs = path.resolve(root, n);
  const rel = path.relative(root, abs);
  if (rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return { ok: false, rel: n, abs, why: '저장소 밖' };
  if (linkEscapes(root, abs)) return { ok: false, rel: n, abs, why: '저장소 밖(링크 · 정션)' };
  let st = null;
  try { st = fs.statSync(abs); } catch { st = null; }
  if (mustExistAsFile && !(st && st.isFile())) return { ok: false, rel: n, abs, exists: !!st, why: st ? '파일이 아님(폴더)' : '없음' };
  return { ok: true, rel: n, abs, exists: !!st, isFile: !!(st && st.isFile()) };
}

/** 새 파일 자리 — 저장소 안이고, 아직 없고, 가장 가까운 기존 조상이 폴더여야 한다. */
function newFileCheck(repo, p) {
  const c = repoPathCheck(repo, p);
  if (!c.ok) return c;
  if (c.exists) return { ...c, ok: false, why: '이미 있음(기존 파일과 겹침)' };
  let dir = path.dirname(c.abs);
  const root = path.resolve(repo);
  for (;;) {
    let st = null;
    try { st = fs.statSync(dir); } catch { st = null; }
    if (st) return st.isDirectory() ? c : { ...c, ok: false, why: '부모가 폴더가 아님' };
    if (dir === root || path.dirname(dir) === dir) return { ...c, ok: false, why: '부모 폴더를 찾지 못함' };
    dir = path.dirname(dir);
  }
}

// ── 금지선 ──

const NEGATION = /금지|쓰지\s*않|하지\s*않|사용하지|않는다|않음|말\s*것|말고|forbidden|must\s*not|do\s*not|don't|never/i;
/** 글을 절 단위로 나눈다 — 줄 · 문장 끝 · 쉼표 · 세미콜론 · 「…하고 / …며 / …지만」 연결 어미. */
export function clausesOf(text) {
  return String(text || '')
    .split(/\r?\n|[.。!?;；]\s+|[,，]\s*|(?<=[\p{L}])(?:고|며|면서|지만|는데)\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}
/** 금지선을 「지킨다」고 적은 절(… 금지 · 쓰지 않는다)을 뺀 실제 지시 글. */
export function directiveText(text) {
  return clausesOf(text).filter((c) => !NEGATION.test(c)).join('\n');
}

// GA9 — 「Azure TTS로 실사 배우 연기 금지」처럼 목적어 구문이 끼어도 직접 부정이면 지운다(「연기하고 재시도 금지」는 남는다)
const NEG_TAIL = String.raw`\s*(?:은|는|을|를|로|으로)?\s*(?:실사\s*)?(?:배우\s*)?(?:연기|더빙|음성|목소리)?\s*(?:은|는|을|를|로|으로)?\s*(?:사용|생성|이용|쓰기)?\s*(?:은|는|을|를)?\s*(?:금지|제외|쓰지\s*않|하지\s*않|안\s*쓴|안\s*한|안\s*함)`;
const NEG_HEAD = String.raw`(?:do\s*not|don't|never|no|without)\s+(?:use\s+|using\s+)?`;
// GA9 — EXTERNAL_TTS가 잡는 외부 TTS 표현을 모두 담는다(긴 표현을 먼저)
const BANNED_KW = [String.raw`lyria`, String.raw`eleven\s*labs(?:\s*(?:tts|voice|보이스|음성))?`, String.raw`장기\s*하드웨어`, String.raw`frozen[_\s-]?drop`, String.raw`long[_\s-]?term[_\s-]?hardware`,
  String.raw`외부\s*(?:tts|음성\s*합성|text[-\s]?to[-\s]?speech)`, String.raw`타입\s*캐스트`, String.raw`typecast`,
  String.raw`클로바\s*(?:더빙|보이스|voice)`, String.raw`clova\s*(?:dubbing|voice)`,
  String.raw`(?:google|azure|openai|aws|polly)\s*(?:cloud\s*)?(?:tts|text[-\s]?to[-\s]?speech|음성\s*합성)`];
/** GF4 — 「Lyria 사용 금지」 같은 직접 부정 구문만 지운다(절 전체를 지우지 않아 「Lyria로 음악 생성(재시도 금지)」은 남는다). */
export function maskNegatedBans(text) {
  let t = String(text || '');
  if (!BAN_PREFIXES.some(words => words.some(word => t.toLowerCase().includes(word)))) return t;
  for (const kw of BANNED_KW) {
    t = t.replace(new RegExp(`(?:${kw})${NEG_TAIL}`, 'giu'), ' ').replace(new RegExp(`${NEG_HEAD}(?:${kw})`, 'giu'), ' ');
  }
  return t;
}

const EXTERNAL_TTS = /외부\s*(?:tts|음성\s*합성|text[-\s]?to[-\s]?speech)|타입\s*캐스트|typecast|eleven\s*labs\s*(?:tts|voice|보이스|음성)|클로바\s*(?:더빙|보이스|voice)|clova\s*(?:dubbing|voice)|(?:google|azure|openai|aws|polly)\s*(?:cloud\s*)?(?:tts|text[-\s]?to[-\s]?speech|음성\s*합성)/i;

/** 승인 키 — 옵션 · 환경 변수 · ~/SYNK_보안/오리진/owner_approval.key 차례. */
function approvalKeyOf(opt) {
  if (typeof opt === 'string' && opt) return opt;
  if (process.env.SYNK_OWNER_APPROVAL_KEY) return process.env.SYNK_OWNER_APPROVAL_KEY;
  try { const k = fs.readFileSync(path.join(os.homedir(), 'SYNK_보안', '오리진', 'owner_approval.key'), 'utf8').trim(); return k || null; } catch { return null; }
}

const rawOf = (v) => (v === undefined || v === null ? '' : String(v));
// GA8 · A2 — specFromMarkdown만 붙이는 원문 봉인. 외부 JSON은 심볼을 만들 수 없다(전개 복사에도 남도록 열거 가능)
const MD_RAW = Symbol('synk.comprehension.mdRaw');
const APPROVAL_KEYS = new Set(['ownerApproval', 'ownerApprovalFile']);
const RESERVED_RAW = /^raw(?:Text|BodyText)$/;
const sealed = (s) => !!(s && s[MD_RAW] && s.rawText === s[MD_RAW].rawText && s.rawBodyText === s[MD_RAW].rawBodyText);
/** 문자열 · 배열 · 중첩 객체 안의 문자열을 모두 꺼낸다. */
const collectStrings = (v, seen = new Set()) => (typeof v === 'string' ? [v]
  : v && typeof v === 'object' && !seen.has(v) ? (seen.add(v), Object.values(v).flatMap((x) => collectStrings(x, seen))) : []);
/** 검사 대상 칸 — 승인 칸과(봉인된 마크다운이면) 펜스 원문 rawText만 뺀다. */
const describedEntries = (spec) => Object.entries(spec).filter(([k]) => !APPROVAL_KEYS.has(k) && !(k === 'rawText' && sealed(spec)));
function firstJsonBlock(text) {
  const m = /```json\s*\n([\s\S]*?)```/i.exec(text);
  return m && Object.assign(m, { rest: text.replace(m[0], () => '') });
}
/** GA3 · GA8 — 검문이 보는 원문을 모두 묶는다. 파서가 봉인한 마크다운만 펜스 안 승인 칸을 빼고, 그 밖은 원문 전체를 묶는다. */
function rawBinding(s) {
  const b = sealed(s) && firstJsonBlock(s[MD_RAW].rawText);
  if (b) {
    try {
      const { ownerApproval: _a, ownerApprovalFile: _f, ...rawBlock } = JSON.parse(b[1]);
      return { rawBodyText: s[MD_RAW].rawBodyText, rawBlock };
    } catch { /* 아래 원문 전체 */ }
  }
  return { rawText: rawOf(s && s.rawText), rawBodyText: rawOf(s && s.rawBodyText) };
}
const BASE_KEYS = new Set(['targetFiles', 'newFiles', 'requiredSymbols', 'verificationCommands', 'forbiddenPatterns', 'summary', 'mentionedPaths', 'touchesSanctuary', 'rawText', 'rawBodyText', ...APPROVAL_KEYS]);

/**
 * 스펙 지문 — 승인 기록이 묶이는 대상. 승인 칸만 뺀다.
 * GA27 · GA2 — 원문(봉인된 마크다운은 블록 밖 본문 + 승인 칸 뺀 블록) · mentionedPaths · touchesSanctuary를 언제나 묶고,
 * GA1 — 그 밖의 설명 칸(instructions · steps · notes 등)과 설명 글에서 뽑은 경로도 묶어 승인 뒤 지시를 바꾸면 지문이 어긋난다.
 */
export function specSha256(spec) {
  const s = spec || {};
  return sha256(canonical({
    ...rawBinding(s),
    mentionedPaths: [...new Set((Array.isArray(s.mentionedPaths) ? s.mentionedPaths : []).map(norm))].sort(),
    touchesSanctuary: s.touchesSanctuary === true,
    extraFields: Object.fromEntries(Object.entries(s).filter(([k]) => !BASE_KEYS.has(k))),
    extractedDescriptionPaths: [...new Set(descriptionPaths(s))].sort(),
    targetFiles: [...new Set((s.targetFiles || []).map(norm))].sort(),
    newFiles: [...new Set((s.newFiles || []).map(norm))].sort(),
    requiredSymbols: (s.requiredSymbols || []).map((x) => (typeof x === 'string' ? x : `${norm(x && x.file)}#${x && x.name}`)).sort(),
    verificationCommands: (s.verificationCommands || []).map((c) => (c && typeof c === 'object' ? JSON.stringify([String(c.cmd ?? ''), String(c.expect ?? '')]) : JSON.stringify(String(c)))),
    forbiddenPatterns: (s.forbiddenPatterns || []).map(String),
    summary: String(s.summary || ''),
  }));
}

/** 승인 기록 서명 — HMAC-SHA256(키, 정규 JSON(signature 뺀 기록)). */
export function signApprovalRecord(record, key) {
  const { signature: _, ...body } = record || {};
  return crypto.createHmac('sha256', String(key)).update(canonical(body), 'utf8').digest('hex');
}

/** 성역 승인 기록 검증 — 서명 · 스펙 지문 · 대상 성역 파일 목록이 모두 맞아야 한다. */
export function verifySanctuaryApproval(spec, touched, { repo = REPO, approvalKey = null } = {}) {
  let rec = spec.ownerApproval && typeof spec.ownerApproval === 'object' ? spec.ownerApproval : null;
  if (!rec && typeof spec.ownerApprovalFile === 'string' && spec.ownerApprovalFile.trim()) {
    try { rec = readJsonSafeSync(path.resolve(repo, spec.ownerApprovalFile)); } catch { return { ok: false, why: '승인 기록 파일을 읽지 못함' }; }
  }
  if (!rec || typeof rec !== 'object') return { ok: false, why: '서명된 승인 기록 없음(64자 해시만으로는 승인이 아니다)' };
  const key = approvalKeyOf(approvalKey);
  if (!key) return { ok: false, why: '승인 키가 없어 서명을 확인할 수 없음' };
  if (rec.kind !== 'sanctuary_change_approval') return { ok: false, why: '승인 기록 종류가 다름' };
  if (typeof rec.approved_by !== 'string' || !rec.approved_by.trim()) return { ok: false, why: '승인자 없음' };
  if (typeof rec.signature !== 'string' || rec.signature !== signApprovalRecord(rec, key)) return { ok: false, why: '서명 불일치' };
  if (rec.spec_sha256 !== specSha256(spec)) return { ok: false, why: '스펙 지문 불일치(승인 뒤 스펙이 바뀜)' };
  const want = [...new Set(touched)].sort();
  const got = [...new Set((Array.isArray(rec.sanctuary_files) ? rec.sanctuary_files : []).map(norm))].sort();
  if (canonical(want) !== canonical(got)) return { ok: false, why: '승인한 성역 파일 목록 불일치' };
  return { ok: true };
}

/**
 * GA72 — 저장소 기준 실제 대상의 상대 경로. 실존 경로(없으면 가장 가까운 실존 조상)의 realpath에 남은 조각을 붙여
 * 저장소 realpath 기준으로 환산한다. 저장소 밖 · 풀 수 없으면 null.
 */
export function resolveRealRelInRepo(repo, p) {
  const n = norm(p);
  if (!n || path.isAbsolute(n) || /^[A-Za-z]:/.test(n)) return null;
  let realRoot;
  try { realRoot = realOf(path.resolve(repo)); } catch { return null; }
  const root = path.resolve(repo);
  const abs = path.resolve(root, n);
  if (!inside(root, abs)) return null;
  const rest = [];
  let probe = abs;
  for (;;) {
    let real = null;
    try { real = realOf(probe); } catch { real = null; }
    if (real) {
      const full = rest.length ? path.join(real, ...rest.reverse()) : real;
      if (!inside(realRoot, full)) return null;
      const rel = path.relative(realRoot, full).split(path.sep).join('/');
      return rel || null;
    }
    if (probe === root || path.dirname(probe) === probe) return null;
    rest.push(path.basename(probe));
    probe = path.dirname(probe);
  }
}

const BAN_PREFIXES = [
  ['lyria'], ['eleven'],
  ['외부', '타입', 'typecast', 'eleven', '클로바', 'clova', 'google', 'azure', 'openai', 'aws', 'polly'],
  ['장기', 'frozen', 'long', '하드웨어'],
];
const BAN_RULES = [
  ['Lyria 음악 생성 금지(공통 작업 선호)', /lyria/i],
  ['ElevenLabs 음악 생성 금지(공통 작업 선호)', /eleven\s*labs/i, /(음악|노래|music|song|bgm|작곡)/i],
  ['외부 TTS로 실사 배우 연기 금지(공통 작업 선호)', EXTERNAL_TTS, /(실사|배우|actor|연기)/i],
  ['장기 하드웨어는 완전 동결(frozen_drop)', /장기\s*하드웨어|frozen[_\s-]?drop|long[_\s-]?term[_\s-]?hardware|하드웨어\s*(시제품|양산|제작)/i],
];
function instructionText(spec) {
  // A2 — 승인 칸(과 봉인된 펜스 원문) 밖의 모든 칸 글을 본다. forbiddenPatterns는 막을 무늬 목록이라 사용 지시가 아니다
  return describedEntries(spec).filter(([k]) => k !== 'forbiddenPatterns').flatMap(([, v]) => collectStrings(v)).map(maskNegatedBans).join('\n');
}
function checkBans(text) {
  return BAN_RULES.filter(([, ...patterns]) => patterns.every(re => re.test(text))).map(([reason]) => reason);
}
export function prohibitedViolations(spec, options) {
  return [...checkBans(instructionText(spec)), ...approvalViolations(spec, options)];
}
function approvalViolations(spec, { isSanctuaryPath, repo = REPO, approvalKey = null }) {
  const out = [];
  const symbolFiles = (spec.requiredSymbols || []).map((s) => parseSymbol(s).file).filter(Boolean);
  // GG1 — 검증 명령이 쓰거나 가리키는 경로도 성역 접촉으로 본다
  const cmdPaths = [...(spec.verificationCommands || []).flatMap((c) => commandPaths(splitCmd(c).cmd, repo)), ...descriptionPaths(spec, repo)];
  // GA72 — 저장소 안 정션 · 링크 별칭(work/alias → docs/오리진)도 실제 대상 경로로 성역을 판정한다
  const touched = [...new Set([...new Set([...(spec.targetFiles || []), ...(spec.newFiles || []), ...symbolFiles, ...cmdPaths, ...(spec.mentionedPaths || [])].map(norm))].map((p) => {
    const realRel = resolveRealRelInRepo(repo, p);
    if (realRel && realRel !== p && isSanctuaryPath(realRel)) return realRel;
    return isSanctuaryPath(p) ? p : null;
  }).filter(Boolean))];
  if (spec.touchesSanctuary === true || touched.length) {
    const v = verifySanctuaryApproval(spec, touched, { repo, approvalKey });
    if (!v.ok) out.push(`승인 없는 성역 수정(${touched.length ? touched.join(', ') : 'touchesSanctuary'}) — ${v.why}. .tmp/기술흡수/성역제안/<id>.patch와 법인 소유자 서명 승인이 먼저다`);
  }
  return out;
}

// ── 심볼 ──

// GA17 — 이 낱말 뒤의 '/'는 나눗셈이 아니라 정규식 리터럴의 시작이다
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'void', 'delete', 'in', 'instanceof', 'new', 'throw', 'case', 'yield', 'await', 'else', 'do']);
const IDENT_CH = /[\p{L}\p{N}_$]/u;
/** i 자리의 '/'가 정규식 리터럴이면 닫는 '/' 다음 깃발 끝 위치, 아니면 -1. 같은 줄 안에서 닫혀야 한다. */
function regexEnd(s, i) {
  let j = i + 1;
  let inClass = false;
  while (j < s.length) {
    const ch = s[j];
    if (ch === '\n' || ch === '\r') return -1;
    if (ch === '\\') { j += 2; continue; }
    if (inClass) { if (ch === ']') inClass = false; }
    else if (ch === '[') inClass = true;
    else if (ch === '/') break;
    j += 1;
  }
  if (j >= s.length || j === i + 1) return -1;
  j += 1;
  while (j < s.length && /[a-z]/i.test(s[j])) j += 1;
  return j;
}

/**
 * JS 주석(// · /* *\/)을 걷어 낸다 — 문자열 · 템플릿 안의 //는 건드리지 않는다.
 * blankStrings면 문자열 본문을, blankRegex면(GA17) 정규식 리터럴 본문도 비운다. 직전 의미 토큰이 식별자 · 숫자 · ) · ] · ++ · --이면 '/'는 나눗셈이다.
 */
export function stripJsComments(code, { blankStrings = false, blankRegex = false } = {}) {
  const s = String(code || '');
  let out = '';
  let i = 0;
  let prev = ''; // 직전 의미 토큰의 끝 글자('"'는 문자열 · 정규식 같은 피연산자)
  let prev2 = '';
  let word = ''; // 직전 토큰이 식별자면 그 낱말
  const mark = (ch, w = '') => { prev2 = prev; prev = ch; word = w; };
  while (i < s.length) {
    const c = s[i];
    const d = s[i + 1];
    if (c === '/' && d === '/') { while (i < s.length && s[i] !== '\n') i += 1; continue; }
    if (c === '/' && d === '*') { const e = s.indexOf('*/', i + 2); const end = e < 0 ? s.length : e + 2; out += s.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < s.length && s[j] !== c) { if (s[j] === '\\') j += 1; else if (c !== '`' && s[j] === '\n') break; j += 1; }
      out += blankStrings ? `${c}${c}` : s.slice(i, j + 1);
      i = j + 1;
      mark('"');
      continue;
    }
    if (blankRegex && c === '/') {
      const divides = word ? !REGEX_AFTER_WORD.has(word)
        : prev === '"' || prev === ')' || prev === ']' || (prev === '+' && prev2 === '+') || (prev === '-' && prev2 === '-');
      const end = divides ? -1 : regexEnd(s, i);
      if (end > 0) {
        const body = s.slice(i, end);
        const close = body.lastIndexOf('/');
        out += `/${' '.repeat(close - 1)}/${body.slice(close + 1)}`;
        i = end;
        mark('"');
        continue;
      }
    }
    if (IDENT_CH.test(c)) {
      let j = i;
      while (j < s.length && IDENT_CH.test(s[j])) j += 1;
      const w = s.slice(i, j);
      out += w;
      i = j;
      mark(w[w.length - 1], /^[\p{N}]/u.test(w) ? '' : w);
      if (/^[\p{N}]/u.test(w)) prev = ')'; // 숫자 뒤 '/'는 나눗셈
      continue;
    }
    out += c;
    i += 1;
    if (!/\s/.test(c)) mark(c);
  }
  return out;
}

/** Python 주석(#)과 문자열 본문(삼중 따옴표 · 한 줄)을 줄바꿈만 남기고 비운다 — docstring 안의 예시 def를 정의로 세지 않는다(GG7). */
export function stripPyComments(code) {
  return String(code || '').replace(/#[^\n]*|("""|''')(?:\\[\s\S]|(?!\1)[\s\S])*(?:\1|$)|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?/g, (m) => m.replace(/[^\n]/g, ' '));
}

const B = '(?<![\\p{L}\\p{N}_$])';
const E = '(?![\\p{L}\\p{N}_$])';

/** GG6 — module.exports = { … } 의 맨 바깥 칸 이름(key: 값의 왼쪽 · 단축 키 · 메서드)만 뽑는다. src는 문자열 · 주석을 비운 코드. */
function cjsExportKeys(src) {
  const keys = new Set();
  for (const m of src.matchAll(/(?<![\p{L}\p{N}_$.])module\.exports\s*=\s*\{/gu)) {
    let depth = 0;
    let part = '';
    const flush = () => { const k = /^\s*(?:(?:async|get|set)\s+(?=[\p{L}_$*]))?\*?\s*([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:[:(]|$)/u.exec(part); if (k) keys.add(k[1]); part = ''; };
    for (let i = m.index + m[0].length; i < src.length; i += 1) {
      const ch = src[i];
      if (depth === 0 && (ch === ',' || ch === '}')) { flush(); if (ch === '}') break; continue; }
      if ('{[('.includes(ch)) depth += 1; else if ('}])'.includes(ch)) depth -= 1;
      part += ch;
    }
  }
  return keys;
}

/** 심볼이 (주석을 걷어 낸) 코드에 정의 · export되어 있는가. lang: 'py' | 'js'. */
export function symbolDefined(code, name, lang = 'js') {
  const n = esc(name);
  if (lang === 'py') {
    const src = stripPyComments(code);
    return [
      new RegExp(`^[ \\t]*(?:async[ \\t]+)?def[ \\t]+${n}[ \\t]*\\(`, 'mu'),
      new RegExp(`^[ \\t]*class[ \\t]+${n}${E}`, 'mu'),
      new RegExp(`^${n}[ \\t]*(?::[^=\\n]*)?=`, 'mu'),
    ].some((re) => re.test(src));
  }
  const src = stripJsComments(code, { blankStrings: true, blankRegex: true });
  const defs = [
    new RegExp(`${B}(?:async\\s+)?function\\s*\\*?\\s*${n}\\s*\\(`, 'u'),
    new RegExp(`${B}class\\s+${n}${E}`, 'u'),
    new RegExp(`${B}(?:const|let|var)\\s+${n}\\s*=`, 'u'),
    new RegExp(`${B}(?:module\\.)?exports\\.${n}\\s*=(?!=)`, 'u'),
  ];
  return defs.some((re) => re.test(src)) || esmExportNames(src).has(name) || cjsExportKeys(src).has(name);
}
/** GA6 — export { a, b as c } 의 공개 이름(as가 있으면 as 뒤 이름만). */
function esmExportNames(src) {
  const out = new Set();
  for (const m of src.matchAll(/(?<![\p{L}\p{N}_$])export\s*\{([^}]*)\}/gu)) {
    for (const part of m[1].split(',')) {
      const x = /^\s*(?:type\s+)?([\p{L}\p{N}_$]+)(?:\s+as\s+([\p{L}\p{N}_$]+))?\s*$/u.exec(part);
      if (x) out.add(x[2] || x[1]);
    }
  }
  return out;
}

function parseSymbol(s) {
  if (s && typeof s === 'object') return { file: norm(s.file), name: String(s.name || '') };
  const m = /^(.+?)#([\p{L}\p{N}_$]+)$/u.exec(String(s || ''));
  return m ? { file: norm(m[1]), name: m[2] } : { file: '', name: String(s || '') };
}

// ── 점수 ──

/** ① 실존 비율. 대상 · 새 파일 · 심볼을 모두 항목으로 센다. */
export function existenceScore(spec, repo, definitions = new Map()) {
  const targetSet = new Set((spec.targetFiles || []).map(norm));
  const newChecks = new Map((spec.newFiles || []).map((f) => [norm(f), newFileCheck(repo, f)]));
  const isNew = (f) => newChecks.has(f) && newChecks.get(f).ok;
  const items = [];
  for (const f of targetSet) {
    if (newChecks.has(f)) {
      const c = newChecks.get(f);
      items.push({ kind: 'file', target: f, ok: c.ok, how: c.ok ? '새로 만듦' : c.why });
      continue;
    }
    const c = repoPathCheck(repo, f, { mustExistAsFile: true });
    items.push({ kind: 'file', target: f, ok: c.ok, how: c.ok ? '있음' : c.why });
  }
  for (const [f, c] of newChecks) {
    if (targetSet.has(f)) continue;
    items.push({ kind: 'newFile', target: f, ok: c.ok, how: c.ok ? '새로 만듦' : c.why });
  }
  const uniqSymbols = [...new Map((spec.requiredSymbols || []).map((r) => { const x = parseSymbol(r); return [x.file && x.name ? `${x.file}#${x.name}` : `?${String(r)}`, r]; })).values()];
  for (const raw of uniqSymbols) {
    const s = parseSymbol(raw);
    if (!s.file || !s.name) { items.push({ kind: 'symbol', target: String(raw), ok: false, how: '꼴 틀림(파일#이름)' }); continue; }
    if (isNew(s.file)) { items.push({ kind: 'symbol', target: `${s.file}#${s.name}`, ok: true, how: '새로 만듦' }); continue; }
    const c = repoPathCheck(repo, s.file, { mustExistAsFile: true });
    if (!c.ok) { items.push({ kind: 'symbol', target: `${s.file}#${s.name}`, ok: false, how: `파일 ${c.why}` }); continue; }
    const parsed = definitions.get(s.file);
    if (parsed) {
      const ok = parsed.names.has(s.name);
      items.push({ kind: 'symbol', target: s.file + '#' + s.name, ok, how: ok ? '있음' : parsed.empty ? '파일 없음' : '심볼 없음' });
      continue;
    }
    let code = '';
    try { code = fs.readFileSync(c.abs, 'utf8'); } catch { /* 못 읽음 */ }
    const ok = !!code && (syntax.supported(s.file) ? symbolDefined(code, s.name)
      : /\.py$/i.test(s.file) ? symbolDefined(code, s.name, 'py')
      : code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\\n])*'/g, ' ')
        .split(/[^\p{L}\p{N}_$]+/u).includes(s.name));
    items.push({ kind: 'symbol', target: `${s.file}#${s.name}`, ok, how: ok ? '있음' : code ? '심볼 없음' : '파일 없음' });
  }
  // GG8 — 한 경로가 다른 경로의 상위 폴더가 되면(src/report · src/report/index.js) 둘 다 파일일 수 없다: 실존 점수 0
  const all = [...new Set([...targetSet, ...newChecks.keys()])];
  const under = (a, b) => b.toLowerCase().startsWith(`${a.toLowerCase()}/`);
  const clash = all.filter((a) => a && all.some((b) => under(a, b)));
  for (const a of clash) items.push({ kind: 'conflict', target: a, ok: false, how: '파일과 폴더가 같은 경로를 쓴다' });
  const score = items.length && !clash.length ? items.filter((x) => x.ok).length / items.length : 0;
  return { score, items };
}

const RUNNABLE = /^(?:node\s+(?:--test\s+)?\S+|npm\s+test(?:\s|$)|(?:npm|pnpm|yarn)\s+run\s+\S+|npx\s+\S+|python\s+(?:-X\s+utf8\s+)?\S+|pytest\b)/i;
/** 문자열 명령의 기대 설명 — 「명령 → 기대」 꼴이면 화살표 뒤만 기대로 본다. */
const splitCmd = (c) => {
  if (typeof c !== 'string') return { cmd: String((c && c.cmd) || ''), expect: String((c && c.expect) || '') };
  const m = /\s(?:→|=>)\s*/.exec(c);
  return m ? { cmd: c.slice(0, m.index), expect: c.slice(m.index + m[0].length) } : { cmd: c, expect: '' };
};
const SCRIPT_FILE = /^(?:\.\/)?[^\s'"()<>|;&*?=]+\.(?:[cm]?[jt]sx?|py|sh|ps1)$/i;
const KNOWN_DIR_FILE = /^(?:\.\/)?(?:tests|tools|packages|scripts|test)\/[^\s'"]+$/;
// GA26 — 따옴표로 경계가 정해진 토큰은 안의 공백을 허용한다
const QUOTED_SCRIPT_FILE = /^(?:\.{1,2}[\\/])?[^'"()<>|;&*?=\r\n]+\.(?:[cm]?[jt]sx?|py|sh|ps1)$/i;
const QUOTED_KNOWN_DIR_FILE = /^(?:\.{1,2}[\\/])?(?:tests|tools|packages|scripts|test)[\\/][^'"\r\n]+$/;
// 결과물을 쓰는 옵션 — 없는 파일을 가리켜도 된다(실존 검사에서 빼고 성역 판정에는 넣는다)
const OUT_FLAG = String.raw`(?:-o|--(?:output|output-file|out|outfile|out-file|outdir|out-dir|report|report-file|junitxml|junit-xml|log-file|logfile))`;
const ARG = String.raw`("[^"]*"|'[^']*'|[^\s"'|;&<>]+)`;
const unquote = (t) => String(t).replace(/^(["'])([\s\S]*)\1$/, '$2').trim();
/** GG1 — 명령 안의 저장소 경로: 리다이렉션 · 출력 옵션의 대상은 모두, 그 밖의 토큰(--옵션=값 · 따옴표 안 코드 포함)은 파일 꼴이거나 실제로 있는 경로만. */
export function commandPaths(cmd, repo = REPO) {
  const s = String(cmd || '');
  const has = (p) => /[\\/]/.test(p) && repoPathCheck(repo, p).exists === true;
  const out = [...s.matchAll(new RegExp(`"[^"]*"|'[^']*'|(?<![=-])>>?\\|?\\s*${ARG}`, 'g'))].filter((m) => m[1]).map((m) => unquote(m[1])).filter((p) => !/^(?:\/dev\/\w+|nul|\$null)$/i.test(p));
  for (const m of s.matchAll(new RegExp(`(?:^|\\s)${OUT_FLAG}(?:=|\\s+)${ARG}`, 'g'))) { const p = unquote(m[1]); if (/[\\/.]/.test(p) || repoPathCheck(repo, p).exists) out.push(p); }
  const words = [...[...s.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => (m[1] ?? m[2]).trim()).filter((t) => /\s/.test(t) && !/["'`();=]/.test(t)), ...s.split(/[\s'"`(),;=<>|&]+/)];
  for (const t of words) if (t && !/:\/\//.test(t) && !t.startsWith('-') && (FILE_EXT_END.test(t) || has(t))) out.push(t);
  return [...new Set(out.map(norm).filter(Boolean))];
}
/** GF7 · F1 — 명령의 토큰(따옴표를 벗긴 것 포함)에서 시험 · 스크립트 파일을 모두 뽑는다(다섯 폴더 밖 하위 경로와 .py도). */
export function commandFiles(cmd) {
  const out = [];
  // GG4 — --require=./a.cjs처럼 옵션에 붙은 값도 본다(출력 옵션은 아직 없는 파일이라 뺀다)
  const text = String(cmd || '').replace(new RegExp(`(^|\\s)${OUT_FLAG}=${ARG}`, 'g'), '$1').replace(/(^|\s)--?[\w-]+=(?=\S)/g, '$1');
  for (const m of text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    const tok = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (!tok || tok.startsWith('-') || /:\/\//.test(tok)) continue;
    const quoted = m[1] !== undefined || m[2] !== undefined;
    if (quoted ? (QUOTED_SCRIPT_FILE.test(tok) || QUOTED_KNOWN_DIR_FILE.test(tok)) : (SCRIPT_FILE.test(tok) || KNOWN_DIR_FILE.test(tok))) out.push(norm(tok));
  }
  return [...new Set(out)];
}
const CRITERION = /(fail\s*0|pass\b|exit\s*(?:code\s*)?0|끝\s*코드\s*0|통과|(?<!\d)0\s*건|ok\b|기대|expect)/i;

// A1 · GA5 — package.json scripts에서는 node_modules/.bin이 PATH에 붙으므로 npx 없는 로컬 시험 실행기도 스위트다
const LOCAL_RUNNER = /^(?:vitest|jest|mocha|ava|tap|playwright\s+test|cypress\s+run|pytest)(?=\s|$)/i;
// A1 · GA5 · r4 GA2 · GA12 · CA1 · CA2 — 인자 구분자(--) 앞에 도움말 · 버전 · 목록만 보기 · 건조 실행 플래그가 있으면 시험을 돌리지 않는다.
// -V는 어느 실행기든 버전이다. 소문자 -v는 pytest(python -m pytest · unittest)에서만 자세히 보기이고 node · npm · vitest · jest · mocha 등에서는 버전이다
// r5 GA2 · GA7 · GA13 · GA14 — 따옴표는 실행기에 그대로 벗겨져 전달되므로 셸 토큰으로 나눈 뒤 판정한다
const RUNNER_INFO = new Set(['--도움', '--help', '--version', '-h', '-V', '--list', '--list-files', '--listTests', '--list-tests', '--collect-only', '--co', '--dry-run']);
/** r5 — 셸 단어로 나눈다(따옴표를 벗기고 경계는 지킨다). 돌려줌: [{ v: 값, q: 따옴표가 있었나 }]. */
function shellWords(text) {
  const out = []; let cur = ''; let q = null; let had = false; let quoted = false;
  const s = String(text || '');
  const push = () => { if (had) out.push({ v: cur, q: quoted }); cur = ''; had = false; quoted = false; };
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (q) {
      if (c === q) q = null;
      else if (c === '\\' && q === '"' && i + 1 < s.length && /["\\$`]/.test(s[i + 1])) { cur += s[i + 1]; i += 1; }
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") { q = c; had = true; quoted = true; continue; }
    if (c === '\\' && i + 1 < s.length) { cur += s[i + 1]; i += 1; had = true; quoted = true; continue; }
    if (/\s/.test(c)) { push(); continue; }
    cur += c; had = true;
  }
  push();
  return out;
}
/** r5 — 따옴표 없는 첫 -- 앞까지의 셸 단어(따옴표를 벗긴 값). */
function shellTokensBeforeDoubleDash(sub) {
  const words = shellWords(sub);
  const i = words.findIndex((w) => w.v === '--' && !w.q);
  return (i < 0 ? words : words.slice(0, i)).map((w) => w.v);
}
const runnerInfo = (words, pytestFamily) => words.some((w) => RUNNER_INFO.has(w) || (w === '-v' && !pytestFamily));
const binName = (w) => String(w).split(/[\\/]/).pop().replace(/\.(?:exe|cmd|bat)$/i, '').toLowerCase();
const RUNTIME = /^(?:node|nodejs|python|python3|py|deno|bun)$/;
const PY_VALUE = new Set(['-X', '-W', '--check-hash-based-pycs']);
/**
 * r5 GA2 · GA7 · GA9 · GA13 ~ GA15 — 시험을 돌리지 않고 도움말 · 버전 · 목록만 내는 명령인가.
 * 런타임(node · python · deno · bun)은 첫 실행 파일 앞의 런타임 옵션만 본다(뒤는 그 파일의 인자다).
 * node --test · python -m pytest/unittest · deno/bun test처럼 런타임이 시험 실행기가 되면 -- 앞 전부를 실행기 플래그로 본다.
 * 시험 실행기 · 패키지 매니저는 -- 앞의 따옴표 벗긴 토큰을 본다. 소문자 -v는 pytest 계열에서만 자세히 보기다.
 */
const infoOnly = (sub) => {
  let w = shellTokensBeforeDoubleDash(sub);
  while (w.length && /^[A-Za-z_]\w*=/.test(w[0])) w = w.slice(1); // 앞의 환경 변수 대입
  if (!w.length) return false;
  let bin = binName(w[0]);
  let rest = w.slice(1);
  if (bin === 'npx') {
    let i = 0;
    while (i < rest.length && rest[i].startsWith('-')) i += ['-p', '--package'].includes(rest[i]) ? 2 : 1;
    if (runnerInfo(rest.slice(0, Math.min(i, rest.length)), false)) return true; // npx 자신의 버전 · 도움말
    if (i >= rest.length) return false;
    bin = binName(rest[i]); rest = rest.slice(i + 1);
  }
  if (RUNTIME.test(bin)) {
    const py = bin.startsWith('py');
    for (let i = 0; i < rest.length; i += 1) {
      const t = rest[i];
      if (!t.startsWith('-') || t === '-') {
        // 첫 비옵션 토큰 — 실행 파일(뒤는 그 파일의 인자) 또는 deno · bun의 test 하위 명령
        if ((bin === 'deno' || bin === 'bun') && t === 'test') return runnerInfo(rest.slice(i + 1), false);
        return false;
      }
      if (py) {
        if (t === '-m') return /^(?:pytest|unittest)$/.test(rest[i + 1] || '') ? runnerInfo(rest.slice(i + 2), true) : false;
        if (t === '-c') return false;
        if (/^-V+$/.test(t) || ['--version', '-h', '--help', '-?'].includes(t)) return true; // python -v는 가져오기 자세히 보기다
        if (PY_VALUE.has(t)) i += 1;
        continue;
      }
      if (t === '--test') return runnerInfo(rest.slice(i + 1), false);
      if (['-e', '-p', '--eval', '--print'].includes(t) || /^--(?:eval|print)=/.test(t)) return false;
      if (['-v', '-V', '--version', '-h', '--help'].includes(t)) return true;
      if (NODE_VALUE_NAME_RE.test(t)) i += 1;
    }
    return false;
  }
  return runnerInfo(rest, bin === 'pytest');
};
/** r5 GA3 — 패키지 매니저 run <이름> 뒤에서 스크립트로 전달되는 인자(첫 --는 벗기고, 매니저 자신의 플래그는 뺀다). */
const PM_OWN_FLAG = /^(?:--silent|-s|--if-present|--ignore-scripts|--quiet|-q|--loglevel(?:=\S+)?|--workspaces?|--recursive|-r)$/;
function forwardedArgs(words) {
  const i = words.findIndex((w) => w.v === '--' && !w.q);
  const args = i < 0 ? words.filter((w) => !PM_OWN_FLAG.test(w.v)) : [...words.slice(0, i).filter((w) => !PM_OWN_FLAG.test(w.v)), ...words.slice(i + 1)];
  return args.map((w) => w.v);
}
const shellQuote = (v) => (/^[\w@%+=:,./-]+$/.test(v) ? v : `'${String(v).replace(/'/g, `'\\''`)}'`);
/** r5 GA3 — 안쪽 패키지 스크립트 호출이면 { name, extra: [전달 인자] }. */
function innerScriptCall(sub, scripts) {
  const words = shellWords(sub);
  if (!words.length || !/^(?:npm|pnpm|yarn)$/i.test(words[0].v)) return null;
  const pm = words[0].v.toLowerCase();
  let j = 1;
  while (j < words.length && words[j].v.startsWith('-') && !(words[j].v === '--' && !words[j].q)) j += 1; // 매니저 앞 플래그
  const w1 = (words[j] || {}).v;
  if (w1 === 'run' || w1 === 'run-script') {
    let k = j + 1;
    while (k < words.length && PM_OWN_FLAG.test(words[k].v)) k += 1;
    if (k >= words.length) return null;
    return { name: words[k].v, extra: forwardedArgs(words.slice(k + 1)) };
  }
  if (w1 === 'test' || w1 === 't') return { name: 'test', extra: forwardedArgs(words.slice(j + 1)) };
  if (pm !== 'npm' && w1 && Object.hasOwn(scripts || {}, w1)) return { name: w1, extra: forwardedArgs(words.slice(j + 1)) }; // yarn suite · pnpm suite
  return null;
}
/** r4 GA1 · GA8 — 따옴표 밖의 ; · && · ||를 차례대로 나눈다. 돌려줌: [단어, 연산자, 단어, …]. */
function shellTokens(text) {
  const out = []; let cur = ''; let q = null;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (q) { cur += c; if (c === '\\' && q === '"' && i + 1 < text.length) { cur += text[i + 1]; i += 1; } else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    const two = text.slice(i, i + 2);
    if (two === '&&' || two === '||' || c === ';') { out.push(cur.trim(), c === ';' ? ';' : two); cur = ''; if (c !== ';') i += 1; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}
// r5 GA4 · GA8 · GA11 — POSIX 종료 상태는 code & 0xff다. 0이 될 수 없는 것은 셸 내장 false와 256의 배수가 아닌 정수 exit · return뿐이다
// (node -e "process.exit(256)"처럼 인라인 코드는 0으로 끝날 수 있으니 단정하지 않는다)
const EXIT_SHELL = /^(?:exit|return)(?:\s+(\d+))?$/i;
const cannotSucceed = (sub) => {
  if (/^false$/i.test(sub)) return true;
  const ex = EXIT_SHELL.exec(sub);
  return !!(ex && ex[1] !== undefined && Number(ex[1]) % 256 !== 0);
};
const NONE = Object.freeze({ p: false, t: true });
const join = (a, b) => ({ p: a.p || b.p, t: (!a.p || a.t) && (!b.p || b.t) });
/**
 * GA9 · GA3 · GA10 · r4 GA1 · GA8 · r5 GA4 ~ GA6 — 스크립트 본문이 끝 코드 0으로 끝나는 모든 경로에서 실제 시험을 돌려 통과했는가.
 * &&와 ||는 같은 우선순위로 왼쪽부터 묶고((A && B) || C), ;는 앞 문장의 성패와 상관없이 다음 문장으로 넘어간다(exit는 셸을 끝낸다).
 * 각 식은 결과 갈래 Z(0으로 계속) · F(0 아님으로 계속) · X(exit 0으로 셸 끝)마다 { 가능한가 p, 그 갈래 모두에서 시험이 통과했는가 t }를 낸다.
 * 각 단어로 들어오는 갈래도 직전 결과($?)별로 { Z, F }로 나눠 넘긴다 — 인자 없는 exit는 직전 결과를 그대로 셸 결과로 삼는다.
 * 안쪽 npm · pnpm · yarn run은 전달 인자를 본문 끝에 붙여 깊이 4까지 같은 판정으로 본다.
 */
function scriptRuns(scripts, name, seen = new Set(), depth = 0, extra = []) {
  if (depth > 4 || seen.has(name) || !Object.hasOwn(scripts, name) || typeof scripts[name] !== 'string') return false;
  seen.add(name);
  // r5 GA3 — 전달 인자 자체가 비실행 플래그면 무엇을 붙여도 시험을 돌리지 않는다
  if (extra.some((a) => RUNNER_INFO.has(a))) return false;
  const runsTest = (sub) => {
    const inner = innerScriptCall(sub, scripts);
    if (inner) return scriptRuns(scripts, inner.name, new Set(seen), depth + 1, inner.extra);
    if (infoOnly(sub)) return false;
    return LOCAL_RUNNER.test(sub) || (RUNNABLE.test(sub) && !runsNothing(sub));
  };
  const atom = (raw, inc) => {
    const tIn = join(inc.Z, inc.F).t;
    const sub = raw.trim().replace(/^cross-env\s+(?:\w+=\S+\s+)*/i, '');
    if (cannotSucceed(sub)) return { Z: NONE, F: EXIT_SHELL.test(sub) ? NONE : { p: true, t: tIn }, X: NONE };
    const ex = EXIT_SHELL.exec(sub);
    if (ex) return { Z: NONE, F: NONE, X: ex[1] === undefined ? inc.Z : { p: true, t: tIn } }; // 인자 없는 exit: 직전 0인 갈래만 0으로 끝난다
    return { Z: { p: true, t: tIn || runsTest(sub) }, F: { p: true, t: tIn }, X: NONE };
  };
  // r5 GA3 — npm은 전달 인자를 본문 끝에 붙여 실행한다
  const body = extra.length ? `${scripts[name]} ${extra.map(shellQuote).join(' ')}` : scripts[name];
  const tokens = shellTokens(body);
  // r5 GA6 — 끝의 ; 하나(뒤가 비었음)는 유효한 셸 문법이다
  if (tokens.length >= 3 && tokens[tokens.length - 2] === ';' && !tokens[tokens.length - 1]) tokens.splice(-2, 2);
  if (tokens.some((t, i) => i % 2 === 0 && !t)) return false; // 빈 명령(앞뒤 연산자만) — 셸 문법 오류
  let inc = { Z: { p: true, t: false }, F: NONE }; // 이번 문장으로 들어오는 갈래(시작 때 $?는 0)
  let exited = NONE;
  let last = null;
  for (let i = 0; i < tokens.length;) {
    // 한 문장: 단어 (&&|| 단어)*
    let cur = atom(tokens[i], inc);
    i += 1;
    while (i < tokens.length && tokens[i] !== ';') {
      const op = tokens[i]; const right = tokens[i + 1]; i += 2;
      const from = op === '&&' ? { Z: cur.Z, F: NONE } : { Z: NONE, F: cur.F };
      const r = (op === '&&' ? cur.Z : cur.F).p ? atom(right, from) : { Z: NONE, F: NONE, X: NONE };
      cur = op === '&&' ? { Z: r.Z, F: join(cur.F, r.F), X: join(cur.X, r.X) } : { Z: join(cur.Z, r.Z), F: r.F, X: join(cur.X, r.X) };
    }
    if (tokens[i] === ';') i += 1;
    exited = join(exited, cur.X);
    last = cur;
    inc = { Z: cur.Z, F: cur.F };
    if (!cur.Z.p && !cur.F.p) break; // 모든 갈래가 셸을 끝냈다 — 뒤 문장은 돌지 않는다
  }
  const zero = last.Z.p || last.F.p ? join(last.Z, exited) : exited;
  return zero.p && zero.t;
}
/** GG5 · GA9 · r5 GA3 — npm · pnpm · yarn run <이름>(또는 scripts.test가 있는 npm test)이 정의돼 있고 본문(전달 인자 포함)이 실제 검증을 돌리는가. 그런 명령이 아니면 true. */
function packageScriptDefined(cmd, repo) {
  const m = /^(?:npm|pnpm|yarn)\s+(?:run\s+(.+)|(test)(?=\s|$))/i.exec(cmd.trim());
  if (!m) return true;
  const dir = new RegExp(`(?:--prefix|--dir|--cwd)(?:=|\s+)${ARG}`).exec(cmd);
  try {
    const { scripts } = readJsonSafeSync(path.resolve(repo, dir ? unquote(dir[1]) : '.', 'package.json'));
    if (m[2] && !(scripts && typeof scripts.test === 'string')) return true;
    const call = innerScriptCall(dir ? cmd.replace(dir[0], ' ') : cmd, scripts);
    return !!call && !!scripts && scriptRuns(scripts, call.name, new Set(), 0, call.extra);
  } catch { return !!m[2]; }
}

// GA4 — 파일 없이도 시험을 돌리는 명령. GA5 — node 실행 옵션 뒤의 --test도 시험 스위트다
// GA2 · GA9 — 값을 따로 받는 옵션(-r assert)은 그 값까지 읽는다. 인라인 코드 평가(-e · -p)는 시험 자동 탐색이 아니다
// r4 GA3 · GA7 · GA11 — 시험 · 진단 옵션도 값을 공백 뒤에 따로 받는다(node --test-reporter spec --test)
const NODE_VALUE_NAME = String.raw`(?:-r|-C|--require|--import|--conditions|--loader|--experimental-loader|--input-type|--env-file|--env-file-if-exists|--watch-path|--title|--redirect-warnings|--diagnostic-dir|--test-(?:reporter|reporter-destination|name-pattern|skip-pattern|concurrency|timeout|shard|isolation|global-setup|coverage-include|coverage-exclude|coverage-branches|coverage-functions|coverage-lines)|--inspect-port|--debug-port|--heapsnapshot-signal|--heapsnapshot-near-heap-limit|--openssl-config|--tls-cipher-list|--use-largepages|--cpu-prof-dir|--cpu-prof-name|--cpu-prof-interval|--heap-prof-dir|--heap-prof-name|--heap-prof-interval|--report-dir|--report-directory|--report-filename|--report-signal|--max-http-header-size|--secure-heap|--secure-heap-min|--stack-trace-limit|--unhandled-rejections|--trace-event-categories|--trace-event-file-pattern|--disable-warning|--dns-result-order|--icu-data-dir|--localstorage-file|--snapshot-blob|--watch-kill-signal|--experimental-config-file)`;
const NODE_VALUE_NAME_RE = new RegExp(`^${NODE_VALUE_NAME}$`);
const NODE_VALUE_OPT = String.raw`${NODE_VALUE_NAME}\s+(?!-)\S+`;
const NODE_FLAGS = String.raw`(?:(?:${NODE_VALUE_OPT}|--(?!(?:eval|print)(?:=|\s|$))[A-Za-z0-9][\w-]*(?:=\S+)?|-(?![ep](?:\s|$))[A-Za-z])\s+)*`;
const SUITE = new RegExp(String.raw`^(?:npm\s+test|(?:npm|pnpm|yarn)\s+run\s+\S+|pytest|python\s+(?:-X\s+utf8\s+)?-m\s+(?:pytest|unittest)|node\s+${NODE_FLAGS}--test|npx\s+(?:vitest|jest|mocha|playwright\s+test))(?=\s|$)`, 'i');
const INFO = new RegExp(String.raw`^(?:node|npm|npx|pnpm|yarn|python)\s+${NODE_FLAGS}(?:--version|--help|-[vVh])(?=\s|$)[^&|;]*$`);
const runsNothing = (cmd) => INFO.test(cmd) || infoOnly(cmd) || (!commandFiles(cmd).length && (!SUITE.test(cmd) || /\s(?:--version|--help|-h|-V)(?=\s|$)/.test(cmd.split(/\s--\s/)[0])));

/** ③ 완료 조건 구체성. 명령은 문자열 또는 { cmd, expect }. 가리킨 파일이 없으면(새 파일도 아님) 그 명령은 0점 · 실행 불가. */
export function verificationScore(spec, repo) {
  const newSet = new Set((spec.newFiles || []).map(norm).filter((f) => newFileCheck(repo, f).ok));
  const items = (spec.verificationCommands || []).map((c) => {
    const { cmd, expect } = splitCmd(c);
    const runnable = RUNNABLE.test(cmd.trim()) && !runsNothing(cmd.trim());
    const files = commandFiles(cmd);
    const missing = files.filter((f) => !newSet.has(f) && !repoPathCheck(repo, f, { mustExistAsFile: true }).ok);
    const filesOk = files.length > 0 && missing.length === 0;
    const criterion = CRITERION.test(expect); // GF9 — 통과 기준은 기대 설명에서만 본다
    if (missing.length) return { cmd, runnable: false, filesOk: false, criterion, missing, score: 0 };
    if (!packageScriptDefined(cmd, repo)) return { cmd, runnable: false, filesOk, criterion, missingScript: true, score: 0 };
    const s = (runnable ? 0.5 : 0) + (filesOk ? 0.25 : 0) + (criterion ? 0.25 : 0);
    return { cmd, runnable, filesOk, criterion, score: s };
  });
  const score = items.length ? items.reduce((a, x) => a + x.score, 0) / items.length : 0;
  const missingFiles = [...new Set(items.flatMap((x) => x.missing || []))];
  return { score, items, missingFiles };
}

/** ④ 요약 명료성. */
export function clarityScore(spec) {
  const summary = String(spec.summary || '').trim();
  const refs = [...(spec.targetFiles || []), ...(spec.newFiles || []), ...(spec.requiredSymbols || []).map((s) => parseSymbol(s).name)].map((x) => path.basename(norm(x))).filter(Boolean);
  const mentions = refs.some((r) => summary.includes(r));
  let regexOk = true;
  for (const p of spec.forbiddenPatterns || []) { try { new RegExp(p); } catch { regexOk = false; } }
  const s = (summary.length >= 20 ? 0.4 : summary.length ? 0.2 : 0) + (mentions ? 0.4 : 0) + (regexOk ? 0.2 : 0);
  return { score: s, summaryLength: summary.length, mentionsTarget: mentions, forbiddenPatternsValid: regexOk };
}

// ── 마크다운 ──

// 파일로 보는 확장자 — `JSON.parse` · `process.env` 같은 코드 낱말은 파일이 아니다
const FILE_TOKEN = /^(?:\.{1,2}[\\/])?[^\s`*?<>|"':]+\.(?:m?js|cjs|mts|cts|jsx|tsx?|json|jsonl|md|py|sql|ya?ml|html?|css|txt|sh|ps1|toml|gs|csv)$/i;
const FILE_EXT_END = /[^\s\\/]\.(?:m?js|cjs|mts|cts|jsx|tsx?|json|jsonl|md|py|sql|ya?ml|html?|css|txt|sh|ps1|toml|gs|csv|xml|log)$/i;
// GG2 — 공백이 든 저장소 경로(docs/오리진/운영 지침.md). 명령 줄과 여러 파일을 늘어놓은 글은 아니다
const SPACED_PATH = /^(?:\.{1,2}[\\/])?[^`*?<>|"':]+[\\/][^`*?<>|"':]*$/;
const COMMAND_HEAD = /^(?:node|npm|npx|pnpm|yarn|python3?|pytest|git|gh|bash|sh|pwsh|powershell|cat|cp|mv|rm|mkdir|ls|grep|rg|sed|curl|clasp|cd)\s/i;
const PATH_TOKEN = /^(?:\.{1,2}[\\/])?[^\s`<>|"':]*[\\/][^\s`<>|"':]*$/;

const PLAIN_FILE = new RegExp(`^(.*?${FILE_EXT_END.source.slice(0, -1)})(?![\\w/\\\\.-])`, 'i');
/** 글 속 저장소 경로(백틱 없어도). */
function plainPaths(text, repo = REPO) {
  const has = (p) => fs.existsSync(path.join(repo, p));
  // GA7 — 「a.js+docs/b.md」처럼 + · & · ~로 이어 붙인 경로도 조각마다 본다
  const toks = text.replace(/[a-z][\w+.-]*:\/\/\S+/gi, ' ').split(/[\s`'"“”‘’「」『』()[\]{}<>|,;:=*@→·]+/).flatMap((t) => (/[+&~]/.test(t) ? [t, ...t.split(/[+&~]+/)] : [t]));
  return [...new Set(toks.map((tok) => {
    const file = PLAIN_FILE.exec(tok);
    if (file) return norm(file[1]);
    const p = /[\\/]/.test(tok) ? norm(tok.replace(/[.!?…]+$/, '')) : '';
    if (!p || p.startsWith('/') || !has(p.split('/')[0])) return '';
    const bare = p.replace(/(?:에서|으로|로|은|는|이|가|을|를|의|에|와|과|도|만)$/, '');
    return !has(p) && has(bare) ? bare : p;
  }).filter(Boolean))];
}
/** GA1 · A2 — 설명 칸(승인 칸 밖, 배열 · 중첩 객체 안 글 포함)에 적힌 경로. */
// GA6 — forbiddenPatterns는 건드리지 말라는 목록이라 변경 대상이 아니다(승인 지문에는 specSha256이 따로 묶는다)
const descriptionPaths = (spec, repo = REPO) => describedEntries(spec).filter(([k]) => k !== 'forbiddenPatterns').flatMap(([, v]) => collectStrings(v).flatMap((t) => plainPaths(t, repo)));

/** 마크다운 기획 장 → 스펙. ```json 블록이 있으면 그것(깨졌으면 specError: INVALID_SPEC_JSON). */
export function specFromMarkdown(md, { repo = REPO } = {}) {
  const text = String(md || '');
  const block = firstJsonBlock(text);
  // GF10 — 여는 ```json만 있고 닫는 펜스가 없으면 본문 추측으로 넘어가지 않는다
  if (!block && /```json\s*\n/i.test(text)) return { specError: INVALID_SPEC_JSON, specErrorDetail: '```json 블록이 닫히지 않았다', rawText: text };
  if (block) {
    let j;
    try { j = JSON.parse(block[1]); } catch (e) { return { specError: INVALID_SPEC_JSON, specErrorDetail: e.message, rawText: text }; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { specError: INVALID_SPEC_JSON, specErrorDetail: 'json 블록이 객체가 아니다', rawText: text };
    // GA1 · GA8 — 펜스 json도 파서 예약 칸(rawText · rawBodyText)을 직접 넣지 못한다(덮어쓴 뒤 봉인돼 검사에서 빠지는 길을 막는다)
    if (Object.keys(j).some((k) => RESERVED_RAW.test(k))) return { specError: INVALID_SPEC_JSON, specErrorDetail: 'json 블록은 rawText · rawBodyText를 직접 지정할 수 없다', rawText: text };
    // GA73 — 문서 어딘가에 닫히지 않은 코드 펜스가 있거나 본문이 깨졌으면 첫 객체만 믿고 넘어가지 않는다
    if ((text.match(/^ {0,3}```/gm) || []).length % 2 === 1) return { specError: INVALID_SPEC_JSON, specErrorDetail: '닫히지 않은 코드 블록이 있다', rawText: text };
    // F2 — json 블록 밖 본문의 백틱 경로도 성역 접촉 판정(mentionedPaths)에 합친다
    const { rest } = block;
    const body = specFromBody(rest); // A1 — 뒤의 json 블록은 글로만
    body.mentionedPaths.push(...plainPaths(rest.replace(/`[^\s`.]*[\\/][^\s`.]*(?: [^\s`\\/]+)+`/g, ' '), repo)); // 공백 든 백틱 경로는 이미 읽었다
    const bodyPaths = [...(body.newFiles || []).filter((x) => /[\\/]/.test(x) || FILE_EXT_END.test(x)), ...(body.targetFiles || []), ...(body.mentionedPaths || []), ...(body.requiredSymbols || []).map((x) => parseSymbol(x).file)].filter(Boolean);
    // GG3 — 배열이 아닌 mentionedPaths는 그대로 두어 preflight가 형식 오류로 막게 한다
    const mentionedPaths = j.mentionedPaths === undefined || Array.isArray(j.mentionedPaths) ? [...new Set([...(j.mentionedPaths || []), ...bodyPaths])] : j.mentionedPaths;
    // GA27 — 본문의 「성역 수정/변경」 지시는 json의 false · 누락을 이긴다(불리언이 아닌 값은 preflight가 거절하게 그대로 둔다)
    const touchesSanctuary = j.touchesSanctuary === undefined || typeof j.touchesSanctuary === 'boolean'
      ? (j.touchesSanctuary === true || body.touchesSanctuary === true)
      : j.touchesSanctuary;
    let verificationCommands = j.verificationCommands;
    if (verificationCommands === undefined || Array.isArray(verificationCommands)) {
      const have = new Set((verificationCommands || []).map((c) => { const x = splitCmd(c); return x.cmd.trim(); }));
      verificationCommands = [...(verificationCommands || []), ...(body.verificationCommands || []).filter((c) => !have.has(c.cmd.trim()))];
    }
    const out = { ...j, mentionedPaths, touchesSanctuary, verificationCommands, rawText: text, rawBodyText: rest };
    return Object.defineProperty(out, MD_RAW, { value: Object.freeze({ rawText: text, rawBodyText: rest }), enumerable: true });
  }
  return specFromBody(text);
}

function specFromBody(text) {
  const ticks = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim()).filter((t) => !/:\/\//.test(t));
  const symbols = ticks.filter((t) => /^[^\s#]+\.(?:m?js|cjs|mts|jsx|tsx?|py)#[\p{L}\p{N}_$]+$/u.test(t));
  const tickCmds = [...text.matchAll(/`([^`\n]+)`([^`\n]*)/g)].filter((m) => RUNNABLE.test(m[1].trim()) && !/:\/\//.test(m[1]))
    .map((m) => ({ cmd: m[1].trim(), expect: m[2].replace(/`[^`]*`/g, ' ').trim() }));
  const cmds = [...tickCmds, ...[...text.matchAll(/^\s*(node\s+--test\s+.+)$/gm)].map((m) => splitCmd(m[1].trim()))];
  const files = [];
  const mentioned = [];
  for (const t of ticks) {
    const filePart = t.includes('#') ? t.slice(0, t.indexOf('#')) : t;
    if (!filePart) continue;
    if (/\s/.test(filePart)) {
      const words = filePart.split(/\s+/);
      if (words.length > 1 && words.every((w) => FILE_TOKEN.test(w))) files.push(...words.map(norm));
      else if (SPACED_PATH.test(filePart) && FILE_EXT_END.test(filePart) && !COMMAND_HEAD.test(filePart)) files.push(norm(filePart));
      continue;
    }
    if (FILE_TOKEN.test(filePart)) files.push(norm(filePart));
    else if (PATH_TOKEN.test(filePart)) mentioned.push(norm(filePart.replace(/[\\/]?\*+$/, '').replace(/\*/g, '')));
  }
  const newFiles = [...text.matchAll(/(?:새\s*파일|신규|new file)[^\n`]*`([^`]+)`/gi)].map((m) => norm(m[1]));
  const summaryLine = (/^#+\s*(?:요약|summary|한 줄)\s*\n+([^\n]+)/im.exec(text) || /^#\s+([^\n]+)/m.exec(text) || [])[1] || '';
  return {
    targetFiles: [...new Set(files)], newFiles: [...new Set(newFiles)], requiredSymbols: [...new Set(symbols)],
    mentionedPaths: [...new Set(mentioned.filter(Boolean))],
    verificationCommands: [...new Map(cmds.map((c) => [`${c.cmd}\u0000${c.expect}`, c])).values()], summary: summaryLine.trim(), forbiddenPatterns: [], touchesSanctuary: /성역\s*(수정|변경)/.test(text), rawText: text,
  };
}

// ── 본체 ──

/** 검문 본체. */
export async function preflight(specIn, { repo = REPO, isSanctuaryPath, approvalKey = null, env = process.env } = {}) {
  if (!specIn || typeof specIn !== 'object' || Array.isArray(specIn) || specIn.specError) {
    const why = (specIn && specIn.specError) || INVALID_SPEC_JSON;
    return { comprehension_preflight_score: 0, threshold: THRESHOLD, pass: false, code: why, blocked: [`스펙 JSON이 깨졌다(${(specIn && specIn.specErrorDetail) || '객체가 아님'}) — 본문 추측으로 넘어가지 않는다`], parts: { existence: 0, verification: 0, clarity: 0 }, detail: {} };
  }
  const spec = { targetFiles: [], newFiles: [], requiredSymbols: [], forbiddenPatterns: [], verificationCommands: [], mentionedPaths: [], summary: '', ...specIn };
  for (const k of ['targetFiles', 'newFiles', 'requiredSymbols', 'forbiddenPatterns', 'verificationCommands', 'mentionedPaths']) {
    if (!Array.isArray(spec[k])) return { comprehension_preflight_score: 0, threshold: THRESHOLD, pass: false, code: INVALID_SPEC_JSON, blocked: [`${k}가 배열이 아니다`], parts: { existence: 0, verification: 0, clarity: 0 }, detail: {} };
  }
  if (spec.touchesSanctuary !== undefined && typeof spec.touchesSanctuary !== 'boolean') {
    return { comprehension_preflight_score: 0, threshold: THRESHOLD, pass: false, code: INVALID_SPEC_JSON, blocked: ['touchesSanctuary가 불리언이 아니다'], parts: { existence: 0, verification: 0, clarity: 0 }, detail: {} };
  }
  const sanct = isSanctuaryPath || (await sanctuaryCheck());
  const directive = instructionText(spec);
  const approval = approvalViolations(spec, { isSanctuaryPath: sanct, repo, approvalKey });
  const symbols = new Map();
  for (const entry of spec.requiredSymbols) {
    const { file, name } = parseSymbol(entry);
    const valid = file && name;
    const target = valid ? file + '#' + name : String(entry);
    symbols.set(valid ? target : '?' + target, { file, name, target });
  }
  const payload = {
    targets: [...new Set(spec.targetFiles.map(norm))], newFiles: [...new Set(spec.newFiles.map(norm))],
    symbols: [...symbols.values()], clarity: clarityScore(spec), directive, approval,
    rules: BAN_RULES.map(([reason, ...patterns], i) => ({ reason, prefixes: BAN_PREFIXES[i], patterns: patterns.map(re => re.source) })),
    commands: spec.verificationCommands.map(c => {
      const { cmd, expect } = splitCmd(c);
      return { cmd, files: commandFiles(cmd), runnable: RUNNABLE.test(cmd.trim()) && !runsNothing(cmd.trim()),
        criterion: CRITERION.test(expect), script: packageScriptDefined(cmd, repo) };
    }),
  };
  const reply = runNativeCommandSync({
    cmd: 'comprehension-gate', workspaceRoot: path.resolve(repo), payload, env: { ...process.env, ...env },
    jsFallback: () => {
      const definitions = new Map();
      const requested = new Set(payload.symbols.map(s => s.file));
      const paths = new Set([...payload.targets, ...requested, ...payload.commands.flatMap(c => c.files)]);
      for (const file of paths) {
        if (!syntax.supported(file)) continue;
        const check = repoPathCheck(repo, file, { mustExistAsFile: true });
        if (!check.ok) continue;
        try {
          const src = fs.readFileSync(check.abs, 'utf8');
          const ast = syntax.checkSyntax(file, src);
          if (requested.has(file)) definitions.set(file, { names: syntax.definedSymbols(ast), empty: !src });
        }
        catch (e) {
          if (e.code !== 'PARSE_ERROR') throw e;
          return { ok: false, exitCode: 2, result: null, error: e.message };
        }
      }
      return scoreJs(spec, repo, [...checkBans(directive), ...approval], payload.clarity, definitions);
    },
  });
  if (reply.error?.startsWith('PARSE_ERROR:')) {
    return nativeResult({ meta: reply.meta, result: { comprehension_preflight_score: 0, threshold: THRESHOLD, pass: false,
      code: 'PARSE_ERROR', blocked: [reply.error.replace(/ \(byte \d+\)$/, '')],
      parts: { existence: 0, verification: 0, clarity: 0 }, detail: {} } });
  }
  return nativeResult(reply);
}

function scoreJs(spec, repo, violations, cl, definitions) {
  const ex = existenceScore(spec, repo, definitions);
  const ve = verificationScore(spec, repo);
  const raw = WEIGHTS.existence * ex.score + WEIGHTS.verification * ve.score + WEIGHTS.clarity * cl.score;
  // 검증 명령이 없는 시험 파일을 가리키면 필수 완료 조건 미충족 — 기준 바로 아래로 묶는다
  const hardFail = ve.missingFiles.length > 0 || ve.items.some((x) => x.missingScript);
  const score = violations.length ? 0 : hardFail ? Math.min(round4(raw), round4(THRESHOLD - 0.0001)) : round4(raw);
  const pass = !violations.length && !hardFail && score >= THRESHOLD;
  const sanctuaryOnly = violations.length > 0 && violations.every((v) => v.startsWith('승인 없는 성역 수정'));
  return {
    comprehension_preflight_score: score,
    threshold: THRESHOLD,
    pass,
    code: pass ? null : sanctuaryOnly ? APPROVAL_REQUIRED : BELOW,
    blocked: violations,
    ...(hardFail ? { missingVerificationFiles: ve.missingFiles } : {}),
    parts: { existence: round4(ex.score), verification: round4(ve.score), clarity: round4(cl.score) },
    detail: { existence: ex.items, verification: ve.items, clarity: cl },
  };
}

export async function main(argv, { log = console.log } = {}) {
  const args = [...argv];
  const json = args.includes('--json');
  const fail = (code, error, message) => { log(json ? JSON.stringify({ ok: false, pass: false, error, message }) : message); return code; };
  const ri = args.indexOf('--저장소');
  if (ri >= 0 && (args[ri + 1] === undefined || args[ri + 1].startsWith('--'))) return fail(2, 'BAD_ARGS', '--저장소 뒤에 경로가 없다');
  const repo = ri >= 0 ? path.resolve(args[ri + 1]) : REPO;
  const file = args.filter((a, i) => !a.startsWith('--') && (ri < 0 || i !== ri + 1))[0];
  if (!file) return fail(2, 'BAD_ARGS', '사용: node tools/이해도검문.mjs <스펙.json|기획장.md> [--저장소 <경로>] [--json]');
  let text;
  try { text = stripUtf8Bom(fs.readFileSync(file, 'utf8')); } catch (e) { return fail(1, 'READ_FAILED', `스펙 파일을 읽지 못했다: ${file} (${e.code || e.message})`); }
  let spec;
  if (/\.json$/i.test(file)) {
    try { spec = JSON.parse(text); } catch (e) { spec = { specError: INVALID_SPEC_JSON, specErrorDetail: e.message }; }
    // A2 · GA8 — 파서 내부 칸을 외부 JSON이 직접 넣지 못한다
    if (spec && typeof spec === 'object' && Object.keys(spec).some((k) => RESERVED_RAW.test(k))) spec = { specError: INVALID_SPEC_JSON, specErrorDetail: 'JSON 스펙은 rawText · rawBodyText를 직접 지정할 수 없다' };
  }
  let r;
  try { r = await preflight(spec === undefined ? specFromMarkdown(text, { repo }) : spec, { repo }); } catch (e) { return fail(1, 'PREFLIGHT_FAILED', `검문 오류: ${e.message}`); }
  if (json) log(JSON.stringify({ ...r, engine: r.engine }));
  else {
    log(`${r.pass ? '통과' : `차단 · ${r.code}`} · comprehension_preflight_score ${r.comprehension_preflight_score.toFixed(4)} (기준 ${THRESHOLD.toFixed(4)})`);
    log(`  실존 ${r.parts.existence} · 완료 조건 ${r.parts.verification} · 명료성 ${r.parts.clarity}`);
    for (const b of r.blocked) log(`  금지선 · ${b}`);
    for (const f of r.missingVerificationFiles || []) log(`  검증 명령의 시험 파일 없음 · ${f}`);
  }
  return r.pass ? 0 : 2;
}

const entryKey = (p) => { let x; try { x = fs.realpathSync.native(p); } catch { x = path.resolve(p); } return process.platform === 'win32' ? x.toLowerCase() : x; };
if (process.argv[1] && entryKey(process.argv[1]) === entryKey(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
