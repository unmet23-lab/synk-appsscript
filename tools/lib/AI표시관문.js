'use strict';
/* ⑦ AI 표시 정책 관문(2026-12-08 SHIFT 숏폼 3대 플랫폼 정책 경보 점검 · 설계 검토 1A-통합 + 2C 반영).
 *
 * tools/올리기전검사.js · tools/작업실예약.js · tools/예약큐.js가 모두 같은 판정 규칙과
 * 단일 음성 근거 수집기(collectVoiceEvidence)를 공유한다.
 *
 * 규칙:
 *   1. AI표시 누락(plate.ai === null):
 *      - 유튜브·인스타·페북(API_PLATFORMS): 편 날짜와 무관하게 항상 고칠 것(ai-label).
 *      - 틱톡: 편 날짜가 AI_POLICY_FIX_FROM(20261209) 미만이 확인된 구판만 확인할 것,
 *        기준일 이후이거나 날짜를 확인할 수 없는 편(fail-closed)은 고칠 것(ai-label, C2PA 소실 대비 토글 확인 안내).
 *      - 그 밖의 플랫폼: 확인할 것(ai-label).
 *   2. AI표시 false 오기재(plate.ai === false):
 *      - 실사 AI 인물(오팔린실사 · PULSE · 실사 플래그 — LAB은 tools/lib/LAB이야기관문.js 편형식판정 재사용),
 *        준비.json 명시 AI 표식(AI생성 · AI음성 · AI영상 · realisticSynthetic),
 *        비-LAB 편의 AI 나레이션 음성 근거(단일 상대경로 Shadow Overlay 수집기 collectVoiceEvidence:
 *        운영 사본/워크트리가 공용 작업본 mediaRoot의 같은 상대경로 파일을 우선 가리고,
 *        유효 빈 vo.json이 지배하는 하위 트리의 옛 fallback 오디오는 억제하며,
 *        손상된 vo.json·계획.json은 fail-closed로 근거 있음 처리, MAX_DEPTH=8 단일 깊이 + realpath 순환 방지)가 있으면
 *        2026-12-09 이상(또는 날짜 미확인) 4대 플랫폼 판을 고칠 것(ai-label-mismatch)으로 차단한다.
 *      - 확인된 구판(< 20261209) 또는 4대 외 플랫폼은 확인할 것(ai-label-mismatch)으로 알린다.
 *      - 만화형 LAB(몽글·마린·까몽 이야기 · 손글씨이름 등 오팔린실사 아닌 LAB)은 명시 AI 표식이 없으면 제외한다.
 *   3. 예외(준비.json 「AI표시판단」 — 설계 검토 2C 엄격 열거형 스키마):
 *      - 누락(ai-label)과 강한 AI 근거(준비.json 명시 AI생성·AI음성·AI영상·realisticSynthetic,
 *        tools/나레이션굽기.mjs vo.json nonEmpty 매니페스트, 비어 있지 않은 음성/계획.json)는 완화할 수 없다.
 *      - 자유 문자열(「까닭」 등)과 알 수 없는 키는 모두 거절한다(문구·근거 모순 원천 차단):
 *          편 공통: { "근거": { "시각"?: "직접촬영"|"비실사", "음성"?: "직접녹음"|"무음" } }
 *          판별 한정: { "<계정>": { "근거": { ... } } } (와일드카드 키 *, all, 전체 거절)
 *      - 검출된 추론 근거(실사 시각 / 음성)마다 대응하는 구조화 근거가 모두 채워진 판만 확인할 것으로 완화하고,
 *        알림 묶기(tools/lib/알림묶기.js)와 검사 이력이 읽는 「AI표시판단」: 시각=… · 음성=… 형식으로 적는다.
 *      - 위협 모델 경계: 정적 관문은 누락·사본 불일치·스키마/명시 표식 모순을 막는다. 의도적 허위 enum 기재의 진위는
 *        정적 관문의 한계이며, 완화된 판의 선언 근거는 검사.json 「항목」과 게시/검사이력.jsonl에 남긴다(12-25부터 화면에는 다시 띄우지 않는다).
 */
const fs = require('node:fs');
const path = require('node:path');
const { FIX, LOOK } = require('./게시글규칙.js');
const 묶음 = require('./게시묶음.js');
const T = require('./계정시간.js');
const { 편형식판정 } = require('./LAB이야기관문.js');

const API_PLATFORMS = new Set(['youtube', 'instagram', 'facebook']);
const AI_LABEL_PLATFORMS = new Set(['youtube', 'instagram', 'facebook', 'tiktok']);
const AI_POLICY_FIX_FROM = '20261209';

const VOICE_SKIP = /^(node_modules|out|\.git|시안|판|게시|.*시험.*|.*후보.*|old|test)$/i;
const VOICE_TOOL = 'tools/나레이션굽기.mjs';
const VOICE_MAX_DEPTH = 8;
const AUDIO_EXT_RE = /\.(wav|mp3|m4a|aac|ogg|flac|opus|webm)$/i;

const REASON_KEY_WILDCARD = /^(?:\*|all|전체)$|\*/i;
const VISUAL_NON_AI_VALUES = new Set(['직접촬영', '비실사']);
const VOICE_NON_AI_VALUES = new Set(['직접녹음', '무음']);

function validYmd(ymd) {
  if (typeof ymd !== 'string' || !/^\d{8}$/.test(ymd)) return null;
  const y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(4, 6)), d = Number(ymd.slice(6, 8));
  if (y < 2020 || y > 2099) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? ymd : null;
}

// 단일 날짜 또는 단일 ISO/공백 시각 문자열만 채택한다(20261208~20261209 같은 날짜 범위는 거절해 다음 출처로 넘긴다 — GA6).
function parseDateField(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return { ymd: null, invalid: false };
  const dash = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$)/.exec(s);
  if (dash) {
    const ok = validYmd(`${dash[1]}${dash[2]}${dash[3]}`);
    return ok ? { ymd: ok, invalid: false } : { ymd: null, invalid: true };
  }
  const compact = /^(\d{8})$/.exec(s);
  if (compact) {
    const ok = validYmd(compact[1]);
    return ok ? { ymd: ok, invalid: false } : { ymd: null, invalid: true };
  }
  return { ymd: null, invalid: true };
}

// 편 날짜(YYYYMMDD):
//   1) 편 폴더 이름의 유효 8자리 날짜(_20261209 · -20261209 · _20261209_v2 · 20261209_... — 마지막 유효 날짜 우선)
//   2) 준비.json 「날짜」 → 「슬롯」(단일 YYYY-MM-DD, 단일 시각 포함, 단일 YYYYMMDD)
//   3) 판[].시각(plates의 현지 날짜 중 가장 늦은 날짜 — fail-closed)
function bundleDateInfo(bundle, plates = []) {
  const name = String(bundle?.name || (bundle?.dir ? path.basename(bundle.dir) : '')).trim();
  let fromName = null;
  for (const m of name.matchAll(/(?:^|[^0-9])(\d{8})(?=$|[^0-9])/g)) {
    const ok = validYmd(m[1]);
    if (ok) fromName = ok;
  }
  const prep = bundle?.prep || {};
  const dDate = parseDateField(prep.날짜);
  const dSlot = parseDateField(prep.슬롯);
  const invalidDate = Boolean(dDate.invalid || dSlot.invalid);
  if (fromName) return { ymd: fromName, source: 'folder', invalidDate };
  if (dDate.ymd) return { ymd: dDate.ymd, source: 'date', invalidDate };
  if (dSlot.ymd) return { ymd: dSlot.ymd, source: 'slot', invalidDate };
  let latestPlate = null;
  const accounts = bundle?.accounts || {};
  for (const p of plates || []) {
    if (!p || p.blog || !p.time) continue;
    let ymd = null;
    const at = Date.parse(p.time);
    if (Number.isFinite(at)) {
      const local = T.localDate(at, T.tzOf(accounts[p.account]));
      ymd = parseDateField(local).ymd;
    }
    if (!ymd) ymd = parseDateField(p.time).ymd;
    if (ymd && (!latestPlate || ymd > latestPlate)) latestPlate = ymd;
  }
  if (latestPlate) return { ymd: latestPlate, source: 'plate', invalidDate };
  return { ymd: null, source: null, invalidDate };
}

function bundleDateYmd(bundle, plates = []) {
  return bundleDateInfo(bundle, plates).ymd;
}

function formatReasonBasis(basis) {
  if (!basis || typeof basis !== 'object') return '';
  const parts = [];
  if (basis.시각) parts.push(`시각=${basis.시각}`);
  if (basis.음성) parts.push(`음성=${basis.음성}`);
  return parts.join(' · ');
}

// 2C 엄격 열거형 스키마: 오직 {"근거": {"시각"?, "음성"?}}만 허용하고 「까닭」·알 수 없는 키는 모두 거절한다.
function parseReasonEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const keys = Object.keys(entry);
  if (keys.length !== 1 || keys[0] !== '근거') return null;
  const basis = entry.근거;
  if (!basis || typeof basis !== 'object' || Array.isArray(basis)) return null;
  const basisKeys = Object.keys(basis);
  if (!basisKeys.length || basisKeys.some((k) => k !== '시각' && k !== '음성')) return null;
  if (basis.시각 !== undefined && typeof basis.시각 !== 'string') return null;
  if (basis.음성 !== undefined && typeof basis.음성 !== 'string') return null;
  const 시각 = basis.시각 === undefined ? null : basis.시각.trim();
  const 음성 = basis.음성 === undefined ? null : basis.음성.trim();
  if (시각 !== null && !VISUAL_NON_AI_VALUES.has(시각)) return null;
  if (음성 !== null && !VOICE_NON_AI_VALUES.has(음성)) return null;
  if (시각 === null && 음성 === null) return null;
  const normalized = { 시각, 음성 };
  return { text: formatReasonBasis(normalized), basis: normalized };
}

// 준비.json 「AI표시판단」 해석(2C 엄격 열거형 스키마 — 자유 문자열·까닭·와일드카드 전면 거절):
//   - 편 공통 객체: { 근거: { 시각?: '직접촬영'|'비실사', 음성?: '직접녹음'|'무음' } }
//   - 판별 한정 객체: { '<계정>': { 근거: { ... } } }
function aiLabelReason(prep, account = null) {
  if (!prep || prep.AI표시판단 === undefined) return { entry: null, byPlate: null, error: null };
  const v = prep.AI표시판단;
  const schemaHint = '준비.json 「AI표시판단」은 자유 문장(까닭) 없이 {"근거": {"시각": "직접촬영"|"비실사", "음성": "직접녹음"|"무음"}} 또는 {"<계정>": {"근거": {...}}} 꼴만 허용한다 — 이번 검사에는 쓰지 않았다';
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    return { entry: null, byPlate: null, error: schemaHint };
  }
  if (Object.prototype.hasOwnProperty.call(v, '근거') || Object.prototype.hasOwnProperty.call(v, '까닭')) {
    const parsed = parseReasonEntry(v);
    if (!parsed) return { entry: null, byPlate: null, error: schemaHint };
    return { entry: parsed, byPlate: null, error: null };
  }
  const byPlate = new Map();
  const badKeys = [];
  for (const [k, val] of Object.entries(v)) {
    const key = String(k || '').trim();
    if (!key || REASON_KEY_WILDCARD.test(key)) { badKeys.push(key || '(빈 키)'); continue; }
    const parsed = parseReasonEntry(val);
    if (!parsed) { badKeys.push(key); continue; }
    byPlate.set(key, parsed);
  }
  const err = badKeys.length
    ? `준비.json 「AI표시판단」의 잘못된 항목(${badKeys.join(', ')})을 무시했다 — 계정 키와 엄격 구조화 {"근거": {"시각"|"음성"}}만 적는다(자유 문장·까닭 불가)`
    : (!byPlate.size ? schemaHint : null);
  const chosen = account && byPlate.has(account) ? byPlate.get(account) : null;
  return { entry: chosen, byPlate, error: err };
}

function normKey(name) {
  return String(name || '').normalize('NFC').toLowerCase();
}

function safeRealpath(p) {
  if (!p) return null;
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

function safeStat(p) {
  if (!p) return null;
  try { return fs.statSync(p); } catch { return null; }
}

// vo.json 상태 판정(E2 · r4 GA2 fail-closed): 'nonEmpty' | 'empty' | 'unreadable' | 'other'
function voJsonState(file) {
  let m;
  try { m = 묶음.readJson(file); } catch { return 'unreadable'; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return 'unreadable';
  if (m.tool !== VOICE_TOOL) return 'other';
  if (!Array.isArray(m.lines)) return 'unreadable';
  return m.lines.length > 0 ? 'nonEmpty' : 'empty';
}

function isNonEmptyVoJson(file) {
  return voJsonState(file) === 'nonEmpty';
}

// 음성/계획.json 상태 판정(E2 fail-closed · E8 빈 계획 섀도우 · r4 GA3 · r5 GA1~GA3):
//   tools/나레이션굽기.mjs loadPlan()(100~109줄)과 동일한 판·필드 규칙으로 판정한다.
//   - raw.versions가 truthy이면 Object.values(raw.versions)의 각 판 v.lines만 읽는다(상위 lines·segments·variants 무시).
//   - raw.versions가 falsy이면 단일 판 raw.lines || raw.segments와 raw.variants(객체·배열 모두 Object.entries 가능)를 읽는다.
//   - 한 판·필드의 구조 오류가 이미 확인된 nonEmpty 강한 근거를 지우지 않는다.
function planJsonState(file) {
  let raw;
  try { raw = 묶음.readJson(file); } catch { return 'unreadable'; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'unreadable';

  let hasNonEmpty = false;
  let hasError = false;

  if (raw.versions) {
    if (typeof raw.versions !== 'object') return 'unreadable';
    for (const v of Object.values(raw.versions)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) { hasError = true; continue; }
      if (v.lines === undefined) continue;
      if (!Array.isArray(v.lines)) { hasError = true; continue; }
      if (v.lines.length > 0) hasNonEmpty = true;
    }
  } else {
    if (raw.versions !== undefined && raw.versions !== null) hasError = true;
    if (raw.lines) {
      if (Array.isArray(raw.lines)) {
        if (raw.lines.length > 0) hasNonEmpty = true;
      } else {
        hasError = true;
      }
    } else if (raw.segments) {
      if (Array.isArray(raw.segments)) {
        if (raw.segments.length > 0) hasNonEmpty = true;
      } else {
        hasError = true;
      }
    } else {
      // tools/나레이션굽기.mjs:101 — 유효한 lines·segments가 모두 없으면 손상 계획(fail-closed, r6 GA1).
      hasError = true;
    }
    if (raw.variants !== undefined && raw.variants !== null) {
      if (typeof raw.variants !== 'object') hasError = true;
      else if (Object.keys(raw.variants).length > 0) hasNonEmpty = true;
    }
  }

  if (hasNonEmpty) return 'nonEmpty';
  if (hasError) return 'unreadable';
  return 'empty';
}

// 운영 사본/워크트리(primary)와 공용 작업본(fallback = mediaRoot 미러) 쌍을 계산한다(E6 동일 realpath 중복 생략).
function overlayRootsOf(bundle) {
  const primaryDir = bundle?.dir ? path.resolve(bundle.dir) : null;
  const hasPrimary = Boolean(primaryDir && safeStat(primaryDir)?.isDirectory());
  let fallbackDir = null;
  if (primaryDir && bundle?.repo && bundle?.mediaRoot) {
    const rel = path.relative(bundle.repo, primaryDir);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      const cand = path.resolve(bundle.mediaRoot, rel);
      if (safeStat(cand)?.isDirectory() && (!hasPrimary || safeRealpath(cand) !== safeRealpath(primaryDir))) {
        fallbackDir = cand;
      }
    }
  }
  return { primaryDir: hasPrimary ? primaryDir : null, fallbackDir };
}

function resolveSingleRoot(bundle, p) {
  if (!bundle || !p || typeof p !== 'string') return null;
  if (path.isAbsolute(p)) return safeStat(p) ? p : null;
  const tries = [];
  if (bundle.repo) tries.push(path.join(bundle.repo, p));
  if (bundle.dir) {
    tries.push(path.resolve(bundle.dir, p), path.resolve(bundle.dir, '게시', p));
  }
  return tries.find((f) => Boolean(safeStat(f))) || null;
}

// 세 경로(올리기전검사 · 작업실예약 · 예약큐) 단일 공용 음성 근거 수집기(설계 검토 1A-통합 · E1~E8):
//   - primary(운영 사본/워크트리)와 fallback(공용 작업본 mediaRoot)을 하나의 상대경로 오버레이로 순회한다.
//   - 같은 상대경로(NFC·소문자 정규화) 파일은 primary가 fallback을 완전히 가린다(GA3 · E5).
//   - 유효 빈 vo.json(lines: [])이 지배하는 하위 트리에서는 옛 fallback 오디오를 근거에서 제외한다(E1).
//   - 손상된 vo.json·음성/계획.json은 fail-closed(근거 있음)로 처리한다(E2).
//   - 단일 MAX_DEPTH=8 + realpath 순환 방지로 remotion/public/vo/ko/voice/v2/*(깊이 6+)까지 일관 검출한다(GA2 · GA7 · E4).
//   - 오디오 확장자(.wav·.mp3·.m4a 등) 확대는 직접 지정 prep.목소리 및 */public/vo/ 내부에만 적용한다(GA1 · E3).
function collectVoiceEvidence(bundle) {
  const { primaryDir, fallbackDir } = overlayRootsOf(bundle);
  if (!primaryDir && !fallbackDir) return [];
  const items = [];
  const seenKeys = new Set();
  const push = (item) => {
    const key = `${item.kind}|${normKey(item.rel)}|${item.source}`;
    if (!seenKeys.has(key)) { seenKeys.add(key); items.push(item); }
  };

  const walkOverlay = (pDir, fDir, relParts, depth, opts, visitedP, visitedF) => {
    if (depth > VOICE_MAX_DEPTH) return;
    let curP = pDir;
    if (curP) {
      const rp = safeRealpath(curP);
      if (visitedP.has(rp)) curP = null;
      else visitedP = new Set([...visitedP, rp]);
    }
    let curF = fDir;
    if (curF) {
      const rf = safeRealpath(curF);
      if (visitedF.has(rf)) curF = null;
      else visitedF = new Set([...visitedF, rf]);
    }
    if (!curP && !curF) return;

    const entryMap = new Map();
    const ingest = (dir, isPrimary) => {
      if (!dir) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const k = normKey(e.name);
        const rec = entryMap.get(k) || { name: e.name, pEntry: null, fEntry: null, pPath: null, fPath: null };
        const full = path.join(dir, e.name);
        if (isPrimary) {
          rec.name = e.name;
          rec.pEntry = e;
          rec.pPath = full;
        } else {
          rec.fEntry = e;
          rec.fPath = full;
        }
        entryMap.set(k, rec);
      }
    };
    ingest(curP, true);
    ingest(curF, false);

    const effFileOf = (rec) => {
      if (!rec) return null;
      if (rec.pEntry) return rec.pEntry.isFile() ? { file: rec.pPath, name: rec.name, source: 'primary' } : null;
      if (rec.fEntry) return rec.fEntry.isFile() ? { file: rec.fPath, name: rec.name, source: 'fallback' } : null;
      return null;
    };

    // E1 · r4 GA1: 매니페스트 권위 규칙 — 운영 사본(primary)의 유효 빈 vo.json만 하위 트리의 fallback 파일(audio·vo.json)을 억제한다.
    //   - fallback에만 있는 빈 vo.json은 같은 fallback의 audio를 억제하지 않는다.
    //   - 상위 primary에 빈 vo.json이 있으면 하위 fallback vo.json은 억제권을 덮거나 근거를 추가하지 못한다.
    let subManifest = opts.manifest;
    const voRec = entryMap.get('vo.json');
    const effVo = effFileOf(voRec);
    if (effVo) {
      if (!(effVo.source === 'fallback' && subManifest?.emptyFromPrimary)) {
        const st = voJsonState(effVo.file);
        const rel = [...relParts, effVo.name].join('/');
        if (st === 'nonEmpty') {
          push({ rel, abs: effVo.file, source: effVo.source, kind: 'voJson', state: 'nonEmpty', via: opts.via, hard: true });
          if (effVo.source === 'primary') subManifest = null;
        } else if (st === 'unreadable') {
          push({ rel, abs: effVo.file, source: effVo.source, kind: 'voJson', state: 'unreadable', via: opts.via, hard: false });
          if (effVo.source === 'primary') subManifest = null;
        } else if (st === 'empty' && effVo.source === 'primary') {
          subManifest = { emptyFromPrimary: true };
        }
      }
    }

    // 음성/ 폴더 직속 산출물(계획.json · *.py)
    const inVoiceRoot = opts.via === 'scan' && relParts.length === 1 && normKey(relParts[0]) === normKey('음성');
    if (inVoiceRoot) {
      const planEff = effFileOf(entryMap.get(normKey('계획.json')));
      if (planEff) {
        const st = planJsonState(planEff.file);
        if (st === 'nonEmpty' || st === 'unreadable') {
          push({ rel: [...relParts, planEff.name].join('/'), abs: planEff.file, source: planEff.source, kind: 'plan', state: st, via: 'scan', hard: st === 'nonEmpty' });
        }
      }
      for (const rec of entryMap.values()) {
        const eff = effFileOf(rec);
        if (eff && /\.py$/i.test(eff.name)) {
          push({ rel: [...relParts, eff.name].join('/'), abs: eff.file, source: eff.source, kind: 'py', state: 'nonEmpty', via: 'scan', hard: false });
        }
      }
    }

    // 오디오 파일 검출(직접 지정 prep.목소리 폴더 또는 */public/vo/** 내부에만 한정 — E3)
    if (opts.inAudioZone) {
      for (const [k, rec] of entryMap) {
        if (k === 'vo.json') continue;
        const eff = effFileOf(rec);
        if (!eff || !AUDIO_EXT_RE.test(eff.name)) continue;
        if (eff.source === 'fallback' && subManifest?.emptyFromPrimary) continue;
        push({ rel: [...relParts, eff.name].join('/'), abs: eff.file, source: eff.source, kind: 'audio', state: 'nonEmpty', via: opts.via, hard: false });
      }
    }

    if (depth >= VOICE_MAX_DEPTH) return;
    const parentIsPublic = relParts.length > 0 && normKey(relParts[relParts.length - 1]) === 'public';
    for (const [k, rec] of entryMap) {
      if (rec.pEntry && !rec.pEntry.isDirectory()) continue; // primary 파일이 동명 fallback 폴더를 가림
      const childP = rec.pEntry?.isDirectory() ? rec.pPath : null;
      const childF = rec.fEntry?.isDirectory() ? rec.fPath : null;
      if (!childP && !childF) continue;
      if (opts.skip && VOICE_SKIP.test(rec.name)) continue;
      const nextAudioZone = opts.inAudioZone || (parentIsPublic && k === 'vo');
      walkOverlay(childP, childF, [...relParts, rec.name], depth + 1, { ...opts, inAudioZone: nextAudioZone, manifest: subManifest }, visitedP, visitedF);
    }
  };

  // 1) 준비.json 「목소리」 직접 지정 경로(파일: audio 또는 vo.json, 폴더: shadow overlay 탐색 — GA1 · A2 · r4 GA4)
  //   - 공용 작업본에 편 미러 폴더(fallbackDir)가 없어도 저장소 기준 공용 경로(예: docs/shared/n1.wav)를 mediaRoot에서 조회한다(r4 GA4).
  const listed = [].concat(bundle?.prep?.목소리 || []).filter((x) => typeof x === 'string' && x.trim());
  const primaryOnlyBundle = primaryDir && bundle?.repo ? { ...bundle, dir: primaryDir, mediaRoot: null } : null;
  const hasMediaRoot = Boolean(bundle?.mediaRoot && (!bundle?.repo || safeRealpath(bundle.mediaRoot) !== safeRealpath(bundle.repo)));
  let virtualFallbackEpDir = fallbackDir;
  if (!virtualFallbackEpDir && hasMediaRoot && primaryDir && bundle?.repo) {
    const relEp = path.relative(bundle.repo, primaryDir);
    if (relEp && !relEp.startsWith('..') && !path.isAbsolute(relEp)) virtualFallbackEpDir = path.resolve(bundle.mediaRoot, relEp);
  }
  const fallbackOnlyBundle = hasMediaRoot
    ? { ...bundle, repo: bundle.mediaRoot, dir: virtualFallbackEpDir, mediaRoot: null }
    : null;
  for (const p of listed) {
    const pHit = primaryOnlyBundle ? resolveSingleRoot(primaryOnlyBundle, p) : null;
    const fHit = fallbackOnlyBundle && !path.isAbsolute(p) ? resolveSingleRoot(fallbackOnlyBundle, p) : null;
    const pSt = safeStat(pHit);
    const fSt = safeStat(fHit);
    const inspectDirectFile = (file, source) => {
      const base = path.basename(file);
      if (normKey(base) === 'vo.json') {
        const st = voJsonState(file);
        if (st === 'nonEmpty') push({ rel: `목소리:${p}`, abs: file, source, kind: 'voJson', state: 'nonEmpty', via: 'direct', hard: true });
        else if (st === 'unreadable') push({ rel: `목소리:${p}`, abs: file, source, kind: 'voJson', state: 'unreadable', via: 'direct', hard: false });
      } else if (AUDIO_EXT_RE.test(base)) {
        push({ rel: `목소리:${p}`, abs: file, source, kind: 'audio', state: 'nonEmpty', via: 'direct', hard: false });
      }
    };
    if (pSt?.isFile()) {
      inspectDirectFile(pHit, 'primary');
    } else if (!pSt && fSt?.isFile()) {
      inspectDirectFile(fHit, 'fallback');
    } else if (pSt?.isDirectory() || (!pSt && fSt?.isDirectory())) {
      walkOverlay(
        pSt?.isDirectory() ? pHit : null,
        fSt?.isDirectory() ? fHit : null,
        [`목소리:${p}`],
        0,
        { inAudioZone: true, skip: false, via: 'direct', manifest: null },
        new Set(),
        new Set(),
      );
    }
  }

  // 2) 편 폴더 기본 오버레이 탐색(음성/계획.json · 음성/*.py · vo.json · */public/vo/**)
  walkOverlay(primaryDir, fallbackDir, [], 0, { inAudioZone: false, skip: true, via: 'scan', manifest: null }, new Set(), new Set());
  return items;
}

function voiceArtifactSummary(bundle, voiceList) {
  const evidence = collectVoiceEvidence(bundle);
  if (evidence.length) {
    return {
      found: true,
      hard: evidence.some((e) => e.hard),
      evidence,
    };
  }
  // bundle.dir가 없는 순수 메모리 단위 시험용 voiceList 폴백
  if (!bundle?.dir && Array.isArray(voiceList) && voiceList.length > 0) {
    const valid = voiceList.filter((v) => v && v.wav && (normKey(path.basename(String(v.wav))) !== 'vo.json' || isNonEmptyVoJson(v.wav)));
    if (valid.length) return { found: true, hard: false, evidence: [] };
  }
  return { found: false, hard: false, evidence: [] };
}

function hasVoiceArtifacts(bundle, voiceList) {
  return voiceArtifactSummary(bundle, voiceList).found;
}

// 구조화된 AI 생성 근거 목록: [{ kind: 'realistic'|'explicit'|'voice', label, hard }]
function aiEvidenceItems(bundle, { voiceList, plates } = {}) {
  const prep = bundle?.prep || {};
  const dir = bundle?.dir || '';
  const name = String(bundle?.name || (dir ? path.basename(dir) : '')).trim();
  const brand = String(prep.브랜드 || '').trim().toUpperCase();
  const isTemplate = /틀$/.test(name);
  const isLab = brand === 'LAB' || (!brand && /^LAB(?:_|$)/i.test(name));
  const isPulse = brand === 'PULSE' || (!brand && /^PULSE(?:_|$)/i.test(name));

  // LAB 형식 판정은 기존 tools/lib/LAB이야기관문.js 편형식판정으로 통일(틀 폴더 제외)
  const prepForFmt = Array.isArray(prep.판) || !Array.isArray(plates)
    ? prep
    : { ...prep, 판: plates.map((p) => ({ 계정: p?.account })) };
  const labFmt = isLab && !isTemplate ? 편형식판정(name, prepForFmt) : null;
  const rawFmt = String(prep.형식 || prep.포맷 || '').trim();
  const isRealFmt = (f) => f === 'PULSE실사' || f === '오팔린실사';
  const explicitNonRealisticLab = isLab && labFmt !== null && !isRealFmt(labFmt)
    && prep.실사 !== true && prep.realisticSynthetic !== true;

  const out = [];
  const realistic = !isTemplate && (
    isRealFmt(labFmt)
    || isRealFmt(rawFmt)
    || rawFmt === '실사'
    || prep.실사 === true
    || prep.realisticSynthetic === true
    || isPulse
    || (!explicitNonRealisticLab && (Boolean(String(prep.실사포맷 || prep.오팔린포맷 || '').trim()) || Boolean(String(prep.출연멤버 || '').trim())))
  );
  if (realistic) {
    out.push({ kind: 'realistic', label: '실사 AI 인물(PULSE)', hard: prep.realisticSynthetic === true });
  }
  const explicitFlags = [];
  if (prep.AI생성 === true) explicitFlags.push('AI생성');
  if (prep.AI음성 === true) explicitFlags.push('AI음성');
  if (prep.AI영상 === true) explicitFlags.push('AI영상');
  if (explicitFlags.length) {
    out.push({ kind: 'explicit', label: `준비.json AI 표식(${explicitFlags.join('·')})`, hard: true });
  }
  if (!isLab) {
    const voice = voiceArtifactSummary(bundle, voiceList);
    if (voice.found) {
      out.push({ kind: 'voice', label: 'AI 나레이션 음성 파일', hard: voice.hard });
    }
  }
  return out;
}

function aiEvidenceOf(bundle, opts = {}) {
  return aiEvidenceItems(bundle, opts).map((x) => x.label);
}

// 구조화 「AI표시판단」 항목이 검출된 AI 근거를 모두 해소하는지 판정한다(2C 축 커버리지 + 강한 근거 완화 금지).
function reasonCoversEvidence(entry, items) {
  if (!entry || !entry.basis || !items.length) return { covered: false, uncovered: items.map((x) => x.label), hardConflict: false };
  const hard = items.filter((x) => x.hard);
  if (hard.length) return { covered: false, uncovered: hard.map((x) => x.label), hardConflict: true };
  const uncovered = [];
  for (const item of items) {
    if (item.kind === 'realistic' && !VISUAL_NON_AI_VALUES.has(entry.basis.시각)) uncovered.push(item.label);
    else if (item.kind === 'voice' && !VOICE_NON_AI_VALUES.has(entry.basis.음성)) uncovered.push(item.label);
  }
  return { covered: uncovered.length === 0, uncovered, hardConflict: false };
}

function aiLabelFindings(bundle, plates, { voiceList, datePlates } = {}) {
  const out = [];
  const list = plates || [];
  const dateInfo = bundleDateInfo(bundle, Array.isArray(datePlates) ? datePlates : list);
  // 확인된 구판(< 20261209)만 완화 유지. 기준일 이후이거나 날짜를 확인할 수 없으면 fail-closed(신규 기준 적용).
  const isOldConfirmed = Boolean(dateInfo.ymd && dateInfo.ymd < AI_POLICY_FIX_FROM);
  const isNew = !isOldConfirmed;

  const judge = aiLabelReason(bundle?.prep);
  if (judge.error) out.push({ level: LOOK, code: 'ai-label-reason', where: '준비.json', message: judge.error });

  let evidenceItems = null;
  for (const plate of list) {
    // tools/올리기전검사.js run()의 판 루프와 동일하게 블로그 판 · 영상 없는 판은 건너뛴다(CA3).
    if (!plate || plate.blog || !plate.video) continue;
    const where = plate.account || `판 ${plate.index + 1}`;
    if (plate.ai === null) {
      if (API_PLATFORMS.has(plate.platform)) {
        out.push({ level: FIX, code: 'ai-label', where, message: '「AI표시」 칸이 없다(AI 목소리·AI 그림이 있으면 true)' });
      } else if (plate.platform === 'tiktok' && isNew) {
        out.push({ level: FIX, code: 'ai-label', where, message: '「AI표시」 칸이 없다(AI 목소리·AI 그림·실사 합성이 있으면 true — 틱톡 2026-12-09 편부터 필수, 재인코딩 시 C2PA 소실 대비 업로드 AI 표시 토글도 확인)' });
      } else {
        out.push({ level: LOOK, code: 'ai-label', where, message: '「AI표시」 칸이 없다(AI 목소리·AI 그림이 있으면 true)' });
      }
      continue;
    }
    if (plate.ai === false) {
      if (evidenceItems === null) evidenceItems = aiEvidenceItems(bundle, { voiceList, plates: Array.isArray(datePlates) ? datePlates : list });
      if (!evidenceItems.length) continue;
      const base = AI_LABEL_PLATFORMS.has(plate.platform) && isNew ? FIX : LOOK;
      const plateEntry = judge.byPlate ? (judge.byPlate.get(plate.account) || null) : judge.entry;
      const why = evidenceItems.map((x) => x.label).join(' · ');
      let level = base;
      let message = `「AI표시」가 false지만 AI 생성 근거(${why})가 있다 — AI 표시를 true로 고친다`;
      if (plateEntry) {
        const check = reasonCoversEvidence(plateEntry, evidenceItems);
        if (check.covered) {
          if (base === FIX) level = LOOK;
          // GA7 + 2C: 예외를 인정한 판에는 true 강제 대신 확인 안내를 남기고, enum 고정 문구로 「AI표시판단」: 형식을 유지한다.
          message = `「AI표시」가 false이며 AI 생성 근거(${why})가 감지됐다 — 현재 AI 표시와 비AI 제작 근거를 확인한다 · 「AI표시판단」: ${plateEntry.text}`;
        } else if (check.hardConflict) {
          message += ` — 명시된 AI 생성 근거(${check.uncovered.join(' · ')})와 모순되어 「AI표시판단」으로 완화할 수 없다`;
        } else {
          message += ` — 「AI표시판단」이 남은 AI 근거(${check.uncovered.join(' · ')})의 구조화 비AI 근거를 채우지 못했다`;
        }
      } else if (base === FIX) {
        message += ' — 실사 촬영·사람 육성이면 준비.json 「AI표시판단」에 엄격 구조화 근거({"근거": {"시각"|"음성"}})를 적는다';
      }
      out.push({ level, code: 'ai-label-mismatch', where, message });
    }
  }
  return out;
}

// tools/예약큐.js용: 고칠 것 목록(findings)을 요약 문자열로 만든다. 없으면 null.
function formatAiLabelBlock(fixes) {
  const list = (fixes || []).filter((f) => f && f.level === FIX);
  if (!list.length) return null;
  const f = list[0];
  return list.length === 1 ? `${f.where} · ${f.message}` : `${f.where} · ${f.message} (외 ${list.length - 1}건)`;
}

function aiLabelBlock(bundle, plates, opts = {}) {
  return formatAiLabelBlock(aiLabelFindings(bundle, plates, opts));
}

module.exports = {
  API_PLATFORMS,
  AI_LABEL_PLATFORMS,
  AI_POLICY_FIX_FROM,
  VOICE_MAX_DEPTH,
  AUDIO_EXT_RE,
  VISUAL_NON_AI_VALUES,
  VOICE_NON_AI_VALUES,
  validYmd,
  parseDateField,
  bundleDateInfo,
  bundleDateYmd,
  formatReasonBasis,
  aiLabelReason,
  voJsonState,
  planJsonState,
  collectVoiceEvidence,
  hasVoiceArtifacts,
  aiEvidenceItems,
  aiEvidenceOf,
  reasonCoversEvidence,
  aiLabelFindings,
  formatAiLabelBlock,
  aiLabelBlock,
};
