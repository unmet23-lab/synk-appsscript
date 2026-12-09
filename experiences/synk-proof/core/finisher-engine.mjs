// SYNK Proof 마감 엔진
//
// 1차(로컬, 0원): slop-rules + claim-extractor + reader-lens(최대 3곳). 로컬 제안도 fact-lock을 통과해야 내보인다.
// 2차(선택형 외부 어댑터): 순서 고정
//   ① 세그먼트 분할([{ sid, text }])
//   ② pii-mask.maskSegments()(고유 센티넬 + 세그먼트별 토큰 순서 기록)
//   ③ 외부 어댑터 호출(가린 본문만 전달)
//   ④ pii-mask.unmaskStrict()(훼손, 누락, 순서 스왑이면 그 세그먼트 원문 롤백)
//   ⑤ fact-lock.verifySegments()(sid 1:1, 사실 불일치면 그 세그먼트 원문 롤백)
// 어떤 단계가 실패해도 원문을 1바이트도 바꾸지 않고 명시적 코드로 돌려준다(Fail-Closed).

import { splitSegments, joinSegments, wireSegments, MAX_DRAFT_CHARS } from './segments.mjs';
import { maskSegments, unmaskStrict, mask, PII_ERROR } from './pii-mask.mjs';
import { verifySegment, verifySegments } from './fact-lock.mjs';
import { scanSegments } from './slop-rules.mjs';
import { extractClaims } from './claim-extractor.mjs';
import { findReaderStops, DEFAULT_PERSONA } from './reader-lens.mjs';

export const PIPELINE_STEPS = Object.freeze(['segment', 'mask', 'adapter', 'unmaskStrict', 'factLock']);
export const ENGINE_ERROR = Object.freeze({
  ADAPTER_FAILED: 'ADAPTER_FAILED',
  ADAPTER_INVALID: 'ADAPTER_INVALID',
  EMPTY_DRAFT: 'EMPTY_DRAFT',
  TOO_LONG: 'TOO_LONG',
  /* ④ unmaskStrict에서 막힌 롤백의 reason(⑤ fact-lock 롤백과 구분한다) */
  PII_UNMASK_FAILED: 'PII_UNMASK_FAILED',
});

/* 실패 반환도 정상 반환과 같은 꼴(pii: { count, kinds, masked })을 쓴다 */
const emptyResult = (code) => ({ ok: false, code, segments: [], findings: [], claims: [], readerStops: [], pii: { count: 0, kinds: [], masked: '' }, factLocked: true });

/**
 * 1차 로컬 점검.
 * @param {string} text
 * @param {{ persona?:string }} [options]
 */
export function runLocalCheck(text, { persona = DEFAULT_PERSONA } = {}) {
  const raw = String(text ?? '').replace(/\r\n?/g, '\n');
  if (raw.length > MAX_DRAFT_CHARS) return emptyResult(ENGINE_ERROR.TOO_LONG);
  const segments = splitSegments(raw);
  if (!segments.length) return emptyResult(ENGINE_ERROR.EMPTY_DRAFT);
  const bySid = new Map(segments.map((s) => [s.sid, s]));
  const findings = scanSegments(segments).map((f) => {
    const original = bySid.get(f.sid).text;
    // suggestion이 빈 글이면 「문장 통째 삭제」 제안이다(좋은 질문입니다! 단독 문장)
    if (f.suggestion === null || f.suggestion === undefined) return { ...f, original, status: 'flagged' };
    const v = verifySegment(original, f.suggestion);
    if (!v.ok) return { ...f, original, suggestion: null, status: 'rolledback', code: v.code, diffs: v.diffs };
    return { ...f, original, status: 'proposed' };
  });
  const claims = extractClaims(segments);
  const readerStops = findReaderStops(segments, persona);
  const m = mask(segments.map((s) => s.text).join('\n'));
  return {
    ok: true,
    segments,
    findings,
    claims,
    readerStops,
    pii: { count: m.order.length, kinds: [...new Set(m.entities.map((e) => e.kind))], masked: m.masked },
    factLocked: findings.every((f) => f.status !== 'rolledback'),
  };
}

/**
 * 2차 외부 어댑터 패스.
 * @param {{sid:string,text:string}[]} segments 원문 세그먼트
 * @param {(req:{segments:{sid:string,text:string}[]}) => Promise<{segments:{sid:string,text:string}[]}>} adapter
 * @param {{ onStep?:(step:string, detail?:object)=>void }} [options]
 */
export async function runExternalPass(segments, adapter, { onStep } = {}) {
  const trace = [];
  const step = (name, detail) => { trace.push(name); if (typeof onStep === 'function') onStep(name, detail); };
  const rollbackAll = (code) => ({
    ok: false,
    code,
    trace,
    results: (segments || []).map((s) => ({ sid: s.sid, original: s.text, revised: s.text, status: 'rolledback', code })),
  });

  // ① 세그먼트 분할
  const wire = wireSegments(segments);
  step('segment', { count: wire.length });
  // ② 개인정보 패턴 가림
  const masked = maskSegments(wire);
  step('mask', { tokens: Object.keys(masked.map).length });
  // ③ 외부 어댑터(가린 본문만)
  let response;
  try {
    if (typeof adapter !== 'function') throw Object.assign(new Error('no adapter'), { code: ENGINE_ERROR.ADAPTER_INVALID });
    response = await adapter({ segments: masked.segments.map((s) => ({ sid: s.sid, text: s.text })) });
  } catch (err) {
    step('adapter', { error: true });
    return rollbackAll(err && err.code === ENGINE_ERROR.ADAPTER_INVALID ? ENGINE_ERROR.ADAPTER_INVALID : ENGINE_ERROR.ADAPTER_FAILED);
  }
  step('adapter', { ok: true });
  const respSegs = response && Array.isArray(response.segments) ? response.segments : null;
  if (!respSegs) return rollbackAll(ENGINE_ERROR.ADAPTER_INVALID);

  // ④ 엄격 복원(세그먼트별 순서 대조)
  const counts = new Map();
  for (const r of respSegs) if (r && typeof r.sid === 'string') counts.set(r.sid, (counts.get(r.sid) || 0) + 1);
  const piiBroken = new Map();
  const restored = new Map();
  for (const seg of wire) {
    if (counts.get(seg.sid) !== 1) continue; // 누락, 중복은 ⑤에서 sid 대조로 롤백
    const r = respSegs.find((x) => x && x.sid === seg.sid);
    const u = unmaskStrict(r.text, masked.map, masked.orders[seg.sid] || [], { prefix: masked.prefix });
    if (!u.ok) piiBroken.set(seg.sid, u);
    else restored.set(seg.sid, u.text);
  }
  step('unmaskStrict', { broken: piiBroken.size });

  // ⑤ 사실 고정 대조(복원된 문장 vs 원문 문장). 가림이 훼손된 세그먼트는 원문을 넣어 대조를 건너뛴다
  const forVerify = respSegs
    .filter((r) => r && typeof r.sid === 'string')
    .map((r) => {
      const base = wire.find((w) => w.sid === r.sid);
      if (counts.get(r.sid) !== 1) return { sid: r.sid, text: typeof r.text === 'string' ? r.text : null };
      if (piiBroken.has(r.sid)) return { sid: r.sid, text: base ? base.text : '' };
      return { sid: r.sid, text: restored.has(r.sid) ? restored.get(r.sid) : null };
    });
  const verdict = verifySegments(wire, forVerify);
  step('factLock', { allLocked: verdict.allLocked });

  const results = verdict.results.map((r) => {
    const broken = piiBroken.get(r.sid);
    if (broken) return { sid: r.sid, original: r.original, revised: r.original, status: 'rolledback', code: PII_ERROR.SENTINEL_BROKEN, reason: ENGINE_ERROR.PII_UNMASK_FAILED, brokenTokens: broken.brokenTokens };
    return r;
  });
  return { ok: results.every((r) => r.status !== 'rolledback'), trace, results, unknownSids: verdict.unknownSids, allLocked: verdict.allLocked, ...(verdict.code ? { code: verdict.code } : {}) };
}

/** 적용한 제안을 반영한 마감본. applied는 { [sid]: text } */
export function composeFinal(segments, applied = {}) {
  return joinSegments(segments, applied);
}
