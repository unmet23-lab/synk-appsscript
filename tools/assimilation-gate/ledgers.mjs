import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

/**
 * r3 GA9 · GA25 · GA30 — 신뢰 평가 실행 기록. 평가기가 골든셋을 실제로 돌린 뒤 { evalRunId, candidateId(assimilationId), rawEvidenceSha256, rawEvidencePath? }를
 * 남긴다. 제출자가 후보 · 벤치 JSON 안에 원자료와 그 지문을 함께 꾸며 넣어도 이 기록에 없으면 Stage 3을 통과하지 못한다(UNTRUSTED_RAW_EVIDENCE).
 * 출처: 이 프로세스의 평가 실행기가 recordTrustedEvalRun으로 등록한 기록 + 호출자가 넘긴 신뢰 평가 원장(options.trustedEvalManifest · CLI --평가원장).
 */
const trustedEvalRuns = [];
const isHex64 = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/i.test(v);
function evalRunEntry(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const cid = e.candidateId ?? e.assimilationId ?? e.assimilation_id;
  if (typeof e.evalRunId !== 'string' || !e.evalRunId.trim() || typeof cid !== 'string' || !cid.trim() || !isHex64(e.rawEvidenceSha256)) return null;
  if (e.rawEvidencePath !== undefined && e.rawEvidencePath !== null && (typeof e.rawEvidencePath !== 'string' || !e.rawEvidencePath.trim())) return null;
  return Object.freeze({ evalRunId: e.evalRunId.trim(), candidateId: cid.trim(), rawEvidenceSha256: e.rawEvidenceSha256.toLowerCase(), rawEvidencePath: e.rawEvidencePath ?? null });
}
/** 평가 실행기가 부른다 — 이 프로세스의 신뢰 평가 기록에 한 건을 더한다(모양이 틀리면 던진다). */
export function recordTrustedEvalRun(entry) {
  const e = evalRunEntry(entry);
  if (!e) throw new Error('INVALID_TRUSTED_EVAL_RUN — { evalRunId, candidateId, rawEvidenceSha256(64 hex) }가 필요하다');
  trustedEvalRuns.push(e);
  return e;
}
/** 신뢰 평가 원장 모양 → 항목 배열. 배열 · { runs: [...] } · JSONL을 받는다. 한 줄이라도 틀리면 null(Fail-Closed). */
export function parseTrustedEvalManifest(v) {
  let list = v;
  if (typeof v === 'string') {
    const t = v.replace(/^\uFEFF/, '').trim();
    if (!t) return [];
    // 배열 JSON · { runs } JSON · 한 줄 이상의 JSONL(한 줄짜리 항목 포함)
    let whole;
    try { whole = JSON.parse(t); } catch { whole = undefined; }
    if (Array.isArray(whole) || (whole && typeof whole === 'object' && Object.hasOwn(whole, 'runs'))) list = whole;
    else { try { list = t.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)); } catch { return null; } }
  }
  if (list && typeof list === 'object' && !Array.isArray(list)) list = list.runs;
  if (!Array.isArray(list)) return null;
  const out = list.map(evalRunEntry);
  return out.every(Boolean) ? out : null;
}
export const evalLedgerOf = (root) => path.join(root, '.tmp', '기술흡수', '평가원장.json');
/** 원자료 지문(과 후보)에 맞는 신뢰 평가 기록 하나. 없으면 null. */
function trustedEvalFor(sha, candidateId, manifest) {
  const given = manifest == null ? [] : parseTrustedEvalManifest(manifest) ?? [];
  const want = String(sha).toLowerCase();
  return [...trustedEvalRuns, ...given].find((e) => e.rawEvidenceSha256 === want && (candidateId == null || e.candidateId === candidateId)) ?? null;
}

export const INITIAL_BASELINE = 'INITIAL_BASELINE';
/** 활성 챔피언 없음(null · 빈 문자열 · INITIAL_BASELINE)을 모두 null로 본다. */
const noChampion = (v) => (v === INITIAL_BASELINE || v === undefined || v === null || (typeof v === 'string' && !v.trim()) ? null : v);
const championRef = (c) => (typeof c.baseline_champion_id === 'string' && c.baseline_champion_id.trim() ? c.baseline_champion_id.trim() : null);
export const nonEmpty = (v) => typeof v === 'string' && !!v.trim();
const isPosTime = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** GC11 — 저장소 기준 기본 챔피언 원장 후보. */
export const championLedgersOf = (root) => Object.freeze([path.join(root, '.tmp', '기술흡수', '챔피언원장.json'), path.join(root, 'docs', '_ops', '챔피언슬롯.json')]);
export const DEFAULT_CHAMPION_LEDGERS = championLedgersOf(REPO);
/**
 * GA45 — 챔피언 원장을 읽는다. 받는 모양: ['id', …] · { active | active_champion_id | current, champions | registered: [id 또는 { id | champion_id }] }.
 * 돌려줌 { ids: Set, active: string|null } — 파일이 없거나 깨졌으면 null(Fail-Closed).
 */
export function loadRegisteredChampions(registryFile) {
  let j;
  try { j = JSON.parse(fs.readFileSync(registryFile, 'utf8')); } catch { return null; }
  const idOf = (x) => (typeof x === 'string' && x.trim() ? x.trim() : (x && typeof x === 'object' && typeof (x.id ?? x.champion_id) === 'string' ? String(x.id ?? x.champion_id).trim() || null : null));
  // GB1 — 읽을 수 없는 줄 · 모르는 모양을 「등록 0건」으로 세면 INITIAL_BASELINE이 열리므로 null(Fail-Closed)
  let list;
  let active = null;
  if (Array.isArray(j)) { list = j; active = j.length ? idOf(j[j.length - 1]) : null; } else if (j && typeof j === 'object') {
    const lists = ['champions', 'registered', 'history'].filter((k) => j[k] !== undefined);
    const actives = ['active', 'active_champion_id', 'current'].filter((k) => j[k] !== undefined);
    if (!(lists.length + actives.length) || lists.some((k) => !Array.isArray(j[k]))) return null;
    const a = j.active ?? j.active_champion_id ?? j.current ?? null;
    active = idOf(a);
    if (a !== null && !active) return null;
    list = [...lists.flatMap((k) => j[k]), ...(active ? [active] : [])];
  } else return null;
  const all = list.map(idOf);
  // GA3 · GA4 — 현역 판본: active_version, 아니면 현역 객체(또는 목록 안 같은 ID 객체)의 version ?? champion_version ?? model_version ?? sha256. 문자열 항목뿐이면 null
  const verOf = (x) => (x && typeof x === 'object' ? x.version ?? x.champion_version ?? x.model_version ?? x.sha256 ?? null : null);
  const av = (Array.isArray(j) ? null : j.active_version ?? j.activeVersion ?? verOf(j.active ?? j.active_champion_id ?? j.current))
    ?? (active ? verOf([...list].reverse().find((x) => x && typeof x === 'object' && idOf(x) === active)) : null);
  return all.every(Boolean) ? { historyGiven: Array.isArray(j) || ['champions', 'registered', 'history'].some((k) => Array.isArray(j[k])), ids: new Set(all), active, activeVersion: typeof av === 'string' && av.trim() ? av.trim() : null } : null;
}
/** GA3 — 원장 현역이 이 후보의 기준 챔피언이면 그 판본(확인할 수 없으면 '' — 거절), 아니면 null(현역 대조는 Stage 4가 한다). */
const ledgerVersion = (led, c) => (led?.active && led.active === c?.baseline_champion_id ? led.activeVersion ?? '' : null);
const idTok = (x) => (typeof x === 'string' ? x.trim() || null : null);
const toIdSet = (v, ids = v instanceof Set ? [...v].map(idTok) : Array.isArray(v) ? v.map((x) => idTok(x) ?? (x && typeof x === 'object' ? idTok(x.id ?? x.champion_id) : null)) : null) => (ids?.every(Boolean) ? new Set(ids) : null);
/** GB3 · B2 — 목록은 등록 이력, 원장 파일은 현역(active)까지 본다. INITIAL_BASELINE은 등록 0건 · 현역 없음일 때만. requireInitial이면 증빙이 없는 최초 배치를 막는다. */
function registryOk(ref, registeredChampions, championRegistryFile, requireInitial = false) {
  const initial = ref === INITIAL_BASELINE;
  const checks = [];
  if (registeredChampions !== null && registeredChampions !== undefined) { const s = toIdSet(registeredChampions); checks.push(!!s && (initial ? s.size === 0 : s.has(ref))); }
  if (championRegistryFile !== null && championRegistryFile !== undefined) { const l = loadRegisteredChampions(championRegistryFile); checks.push(!!l && (initial ? l.ids.size === 0 && !l.active && l.historyGiven : l.active === ref)); }
  return !(requireInitial && initial && !checks.length) && checks.every(Boolean);
}

export const CANARY_LEDGER_STATUSES = Object.freeze(['CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED', 'ROLLED_BACK']);
/** GA5 — 카나리 원장 레코드는 후보 · 회차 ID · 시작 시각 · 묶음 지문 · 상태가 모두 형식에 맞아야 한다(문자열 등 손상 레코드는 무효). */
export const validCanaryRecord = (r, assimilationId) => !!r && typeof r === 'object' && !Array.isArray(r)
  && nonEmpty(assimilationId) && nonEmpty(r.assimilation_id) && r.assimilation_id === assimilationId
  && nonEmpty(r.canary_session_id) && isPosTime(r.canaryStartedAtMs)
  && typeof r.canary_bundle_sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.canary_bundle_sha256) && CANARY_LEDGER_STATUSES.includes(r.status);

export { REPO, ledgerVersion, trustedEvalFor, noChampion, championRef, isPosTime, toIdSet, registryOk };
