'use strict';
/* 고유 학습 포집 — 제작 · 성과 도구가 한 줄로 부르는 Fail-Open 스풀 기록기(2026-12-12 트랙 4).
 *
 * tools/lib/원장스풀러.js의 appendSpoolRecord를 감싼다. 보안 · 잠금 · 64MiB 상한 · 14일 TTL · 만 14세 미만 차단 · 원자 이동은
 * 스풀러가 그대로 지키고, 여기서는 (1) 꺼짐 스위치와 시험 맥락에서 바로 건너뛰고 (2) 같은 사건이 늘 같은 trace_id · diff_id ·
 * reward_id를 받게 결정론 UUID를 만들고 (3) 어떤 실패도 부른 쪽으로 던지지 않는다(본 업무 무영향).
 * 보낸 기록은 tools/원장드레인.mjs가 Supabase RPC로 옮긴다.
 *
 * 스풀 자리: opts.spoolDir → SYNK_LEARNING_SPOOL_DIR → SYNK_TIER4_SPOOL_DIR → 스풀러 기본(~/SYNK_보안/원장스풀).
 * 시험 안에서는 spoolDir을 직접 주거나 SYNK_SPOOL_IN_TEST=1과 환경변수의 경로를 함께 줄 때만 쓴다.
 */
const { createHash } = require('node:crypto');
const { sha256Hex } = require('./cortex-common.cjs');

const SCHEMA = 'synk-learning-capture/v1';
// 고정 이름공간(UUID v5 방식) — 바꾸면 이미 보낸 기록과 멱등 키가 어긋난다
const NAMESPACE = 'c19e4a52-7d3b-5f0e-9a61-5eed0f7a1d42';
// 프로토타입 없는 사전 — 'constructor' · 'toString' · '__proto__'가 함수로 바뀌지 않게
const 낱말 = Object.freeze(Object.assign(Object.create(null), {
  기획: 'planning', 콘티: 'storyboard', 이미지: 'image', 영상: 'video', 글자: 'text', 소리: 'audio',
  모델: 'model', 화면: 'screen', 기타: 'other', 시선: 'gaze', 손: 'hand', 로고: 'logo', 비율: 'ratio', 빛: 'light',
}));

const pending = new Set();

function deterministicUuid(namespace, seed) {
  if (seed === undefined) { seed = namespace; namespace = NAMESPACE; }
  const ns = Buffer.from(String(namespace).replace(/-/g, ''), 'hex');
  const bytes = createHash('sha1').update(Buffer.concat([ns.length === 16 ? ns : Buffer.from(String(namespace)), Buffer.from(String(seed), 'utf8')])).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** task_signature를 서버 규칙(^[a-z][a-z0-9_.-]{2,119}$)에 맞춘다 — 아는 한국어 낱말은 영어로, 나머지 비ASCII는 짧은 해시로 */
function signatureSlug(text) {
  const parts = String(text ?? '').split('.').map((part) => {
    const raw = part.trim();
    if (Object.hasOwn(낱말, raw)) return 낱말[raw];
    const ascii = raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    if (ascii && ascii === raw.toLowerCase()) return ascii;
    return `${ascii ? `${ascii}_` : ''}x${sha256Hex(raw).slice(0, 8)}`;
  }).filter(Boolean);
  let slug = parts.join('.') || 'task.other';
  if (!/^[a-z]/.test(slug)) slug = `t.${slug}`;
  return slug.slice(0, 120).padEnd(3, '_');
}

const switchOff = () => process.env.SYNK_AGENT_LOOP_V1 === 'off' || process.env.SYNK_TIER4_TRACE_V1 === 'off';

/** node --test 안이거나 *.test.js · *.test.mjs · *.test.cjs를 엔트리로 직접 실행 중이면 시험 맥락 — 실제 홈 스풀을 건드리지 않는다 */
// 실행 엔트리(process.argv[1])만 본다 — `node review.mjs tests/a.test.mjs`처럼 시험 파일을 인자로 받는 일반 도구는 오탐하지 않는다
const inTestContext = () => Boolean(process.env.NODE_TEST_CONTEXT) || /\.test\.[cm]?js$/.test(String(process.argv[1] || ''));

/** 어디에 쓸지 — 건너뛰면 { skip } */
function resolveTarget(opts = {}) {
  if (switchOff()) return { skip: { ok: true, skipped: true, reason: 'switch_off' } };
  const envDir = process.env.SYNK_LEARNING_SPOOL_DIR || process.env.SYNK_TIER4_SPOOL_DIR;
  if (inTestContext() && !opts.spoolDir && (process.env.SYNK_SPOOL_IN_TEST !== '1' || !envDir)) {
    return { skip: { ok: true, skipped: true, reason: 'test_context' } };
  }
  return { spoolDir: opts.spoolDir || envDir || undefined };
}

function track(promise) {
  const p = Promise.resolve(promise).catch((error) => ({ ok: false, reason: error?.code ?? 'SPOOL_WRITE_FAILED' }));
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}

// 스풀러가 연령 검사를 import()하는 도중 첫 L1 판정이 같은 모듈을 require()하면
// ERR_REQUIRE_ESM_RACE_CONDITION으로 판단기가 꺼진다. 첫 쓰기 전에 한 번 동기로 읽는다.
const ageGatePath = '../../packages/motif/src/gate.mjs';
let ageGatePrepared = false;
function append(record, spoolDir) {
  if (!ageGatePrepared) {
    try { require(ageGatePath); } catch { /* 모듈이 없는 서버는 스풀러의 기존 연령 검사를 따른다. */ }
    ageGatePrepared = true;
  }
  const { appendSpoolRecord } = require('./원장스풀러.js');
  return appendSpoolRecord(record, spoolDir ? { spoolDir } : {});
}

const plain = (value, fallback) => {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? fallback : JSON.parse(json);
  } catch { return fallback; }
};
const asObject = (value) => {
  const v = plain(value, null);
  return v && typeof v === 'object' && !Array.isArray(v) ? v : { value: v };
};

const tagList = (tags) => [...new Set((Array.isArray(tags) ? tags : [tags]).filter((t) => t != null && String(t).trim()).map((t) => String(t).trim()))];
/** 후보 목록 — 순수 JSON 값만, null 빼고, 같은 값은 한 번만 */
function candidateList(list) {
  if (list == null) return [];
  const seen = new Set();
  return plain(Array.isArray(list) ? list : [list], []).filter((x) => {
    if (x == null) return false;
    const k = JSON.stringify(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** 사람 최종 판정과 AI 초안의 차이 한 건 → 스풀(Fail-Open, 던지지 않는다) */
function captureTasteDiff({ source, businessUnit = 'CONTENTS', taskSignature, stateSnapshot = {}, aiDraftPayload, humanFinalPayload,
  rejectedAlternatives = [], candidateActions, tags = [], actorRole, verifiedByTest, seed, privateSeed = false, spoolDir } = {}) {
  try {
    const target = resolveTarget({ spoolDir });
    if (target.skip) return Promise.resolve(target.skip);
    if (!seed) return Promise.resolve({ ok: false, reason: 'MISSING_SEED' });
    const record = {
      schema: SCHEMA, recordKind: 'taste_human_diff', capturedAt: new Date().toISOString(),
      source: String(source || 'unknown'), businessUnit, taskSignature: signatureSlug(taskSignature),
      seed: privateSeed ? sha256Hex(String(seed)) : String(seed),
      trace_id: deterministicUuid(`trace:${seed}`), diff_id: deterministicUuid(`diff:${seed}`),
      stateSnapshot: asObject(stateSnapshot), aiDraftPayload: asObject(aiDraftPayload), humanFinalPayload: asObject(humanFinalPayload),
      rejectedAlternatives: plain(Array.isArray(rejectedAlternatives) ? rejectedAlternatives : [rejectedAlternatives], []).filter((x) => x != null),
      // 결정 당시 실제로 고를 수 있었던 후보 식별자 — 드레인이 p_candidate_actions로 그대로 쓴다(없으면 탈락안으로 대신)
      candidateActions: candidateList(candidateActions),
      ...(actorRole !== undefined ? { actorRole } : {}),
      ...(typeof verifiedByTest === 'boolean' ? { verifiedByTest } : {}),
      tags: tagList(tags),
    };
    return track(append(record, target.spoolDir));
  } catch (error) {
    return Promise.resolve({ ok: false, reason: error?.code ?? 'CAPTURE_FAILED' });
  }
}

/** 사람이 고르지 않은 결정(AI 검수 통과 등) 한 건 → 스풀(Fail-Open, 던지지 않는다).
 *  human_diff가 아니므로 드레인은 system_ingest_internal_trace 하나만 부른다 — 사람 정답 원장을 오염시키지 않는다 */
function captureDecisionTrace({ source, businessUnit = 'CORE_OPS', taskSignature, executionLayer = 'L2_LLM', provider = 'internal-review-capture',
  stateSnapshot = {}, candidateActions = [], chosenAction, tags = [], seed, privateSeed = false, spoolDir } = {}) {
  try {
    const target = resolveTarget({ spoolDir });
    if (target.skip) return Promise.resolve(target.skip);
    if (!seed) return Promise.resolve({ ok: false, reason: 'MISSING_SEED' });
    const record = {
      schema: SCHEMA, recordKind: 'decision_trace', capturedAt: new Date().toISOString(),
      source: String(source || 'unknown'), businessUnit, taskSignature: signatureSlug(taskSignature),
      // 시드에 경로나 외부 ID가 있을 수 있다. UUID는 원래 시드로 계산하고 스풀에는 지문만 둔다.
      seed: privateSeed ? sha256Hex(String(seed)) : String(seed),
      trace_id: deterministicUuid(`trace:${seed}`),
      executionLayer: String(executionLayer), provider: String(provider),
      stateSnapshot: asObject(stateSnapshot), candidateActions: candidateList(candidateActions), chosenAction: asObject(chosenAction),
      tags: tagList(tags),
    };
    return track(append(record, target.spoolDir));
  } catch (error) {
    return Promise.resolve({ ok: false, reason: error?.code ?? 'CAPTURE_FAILED' });
  }
}

/** 숫자 사이에 구분자가 있는 전화번호도 코드로 복사하지 않는다. */
function safeAsciiToken(value) {
  const code = String(value).replace(/[^a-z0-9_-]/gi, '_');
  if (code.replace(/\D/g, '').length >= 7 || /sk-[a-zA-Z0-9_-]{20}|sb_secret_|sbp_|AIza/.test(code)) return 'redacted_code';
  return code.slice(0, 32);
}

/** 요약을 만드는 작업도 Fail-Open 범위에 넣고 시험과 꺼짐 상태에서는 생략한다. */
function capturePrivateDecision(build, spoolDir) {
  try {
    const target = resolveTarget({ spoolDir });
    if (target.skip) return Promise.resolve(target.skip);
    const trace = build();
    if (!trace) return Promise.resolve({ ok: true, skipped: true });
    if (!trace.seed) return Promise.resolve({ ok: false, reason: 'MISSING_SEED' });
    // 재평가는 별도 사건으로 남기되, 포집 시각이나 태그만 바뀐 재전송은 같은 UUID를 쓴다.
    const payloadKey = JSON.stringify({
      t: signatureSlug(trace.taskSignature),
      l: String(trace.executionLayer || 'L2_LLM'),
      p: String(trace.provider || 'internal-review-capture'),
      s: asObject(trace.stateSnapshot),
      c: candidateList(trace.candidateActions),
      a: asObject(trace.chosenAction),
    });
    const effectiveSeed = trace.strictIdentitySeed === true
      ? String(trace.seed)
      : `${trace.seed}:p=${sha256Hex(payloadKey).slice(0, 16)}`;
    return captureDecisionTrace({ ...trace, seed: effectiveSeed, privateSeed: true, spoolDir: target.spoolDir });
  } catch {
    return Promise.resolve({ ok: false, reason: 'CAPTURE_FAILED' });
  }
}

const postPlatforms = new Set(['instagram', 'youtube', 'threads', 'facebook', 'tiktok', 'x', 'twitter', 'naver', 'blog', 'linkedin',
  'rutube', 'telegram', 'vk', 'xiaohongshu']);
const postPrefixes = Object.freeze({ __proto__: null, yt: 'youtube', ig: 'instagram', tt: 'tiktok', th: 'threads',
  // 게시성과판정.js의 네이버 블로그 열쇠는 naver-blog: 로 시작한다. 기존 nv: 와 같은 분류다.
  fb: 'facebook', x: 'x', nv: 'blog', blog: 'blog', 'naver-blog': 'blog', in: 'linkedin',
  ru: 'rutube', tg: 'telegram', vk: 'vk', xhs: 'xiaohongshu' });
const postFormatTypes = new Set(['youtube-shorts', 'youtube-video', 'instagram-reels', 'instagram-post', 'facebook-reels',
  'tiktok-video', 'rutube-video', 'telegram-post', 'threads-post', 'vk-clip', 'naver-blog-post', 'xiaohongshu-note']);
const postRewardFormats = Object.freeze([...postFormatTypes]);
const postFormats = Object.freeze({ __proto__: null,
  퀴즈: 'content', quiz: 'content', 이야기: 'content', story: 'content', 노래: 'content', song: 'content',
  릴스: 'content', 쇼츠: 'content', content: 'content', 벤치마크: 'benchmark', benchmark: 'benchmark',
  공모: 'contest', contest: 'contest', 디자인: 'design', design: 'design', 팁: 'ai_tip', ai_tip: 'ai_tip',
});
const postToken = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const accountLang = Object.freeze({ __proto__: null,
  tw: 'zh', us: 'en', nz: 'en', ph: 'en', in: 'en', vn: 'vi', jp: 'ja', br: 'pt', mx: 'es', py: 'es',
  ru: 'ru', th: 'th', id: 'id', mm: 'my', uz: 'other', kg: 'other', kh: 'other', lk: 'other', np: 'other',
});
const postRole = Object.freeze({ __proto__: null, 유입: 'reach', 육성: 'nurture', 권위: 'authority', 전환: 'conversion' });

function closedToken(key, value) {
  const token = postToken(value);
  return token && require('./판단모델연결.js').sovereignFeatureTokens[key]?.includes(token) ? token : undefined;
}

function postCohort(fields = {}) {
  const account = postToken(fields.account);
  const prefix = /^(pulse|lab|synkbrief|yuhobuilds|shift|path)-/.exec(account)?.[1];
  // 계정 없이 옛 한글 형식과 자유 기입 브랜드만 있던 행의 특징은 그대로 둔다.
  const fmt = postToken(fields.format);
  const legacyFormat = postFormats[fmt] && !postFormatTypes.has(fmt);
  const hasBrand = account || (postToken(fields.brand) && !legacyFormat);
  const brand = closedToken('brand', fields.brand) ?? prefix ?? (hasBrand ? 'other' : undefined);
  const lang = closedToken('lang', fields.lang) ??
    (/^(synkbrief|yuhobuilds|pulse|shift)-/.test(account) ? 'ko' :
      /^lab-(youtube|instagram|facebook|tiktok)$/.test(account) ? 'mn' :
        accountLang[/^lab-([a-z]{2})-/.exec(account)?.[1]]);
  const roleToken = postToken(fields.role);
  const role = !roleToken ? (brand ? 'none' : undefined) :
    postRole[roleToken] ?? closedToken('role', roleToken) ?? 'other';
  return { ...(brand && { brand }), ...(lang && { lang }), ...(role && { role }) };
}

// 새 스풀을 쓸 때와 옛 스풀을 읽을 때 같은 닫힌 값만 채택한다.
function postRewardFeatures(meta, postKey) {
  const fields = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
  const token = postToken(fields.platform);
  const prefix = typeof postKey === 'string' && postKey.includes(':') ? postKey.split(':', 1)[0].toLowerCase() : '';
  const platform = postPlatforms.has(token) ? token : (postPlatforms.has(prefix) ? prefix : postPrefixes[prefix]);
  const fmt = postToken(fields.format);
  const format = postFormatTypes.has(fmt) && (fmt.split('-', 1)[0] === platform ||
    (platform === 'blog' && fmt === 'naver-blog-post')) ? fmt : undefined;
  const category = postFormats[postToken(fields.category)] ?? postFormats[fmt];
  return { ...(platform && { platform }), ...(format && { format }), ...(category && { category }), ...postCohort(fields) };
}

function delayedRewardVerdict(base, penalty) {
  if (penalty === 0 && base >= 0.75) return 'good';
  if (penalty === 0 && base >= 0.4) return 'fair';
  return 'poor';
}

/** 늦게 오는 성과(게시 72시간 · 7일 등) 한 건 → 스풀(Fail-Open, 던지지 않는다) */
function captureDelayedReward({ source = 'post_perf', businessUnit = 'MARKETING', rewardHorizon, postKey, seed, traceSeed,
  rawOutcomeValue, baseUnhintedScore, penaltyScore = 0, meta = {}, spoolDir } = {}) {
  try {
    const target = resolveTarget({ spoolDir });
    if (target.skip) return Promise.resolve(target.skip);
    const rewardSeed = seed || traceSeed;
    if (!rewardSeed || !rewardHorizon) return Promise.resolve({ ok: false, reason: 'MISSING_SEED' });
    const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const features = postRewardFeatures(meta, postKey);
    // 게시 키와 시드에는 외부 ID가 들어갈 수 있어 스풀에는 지문만 남긴다.
    // 원장 UUID는 이전과 같이 원래 시드로 계산해 재전송해도 사건이 늘지 않는다.
    const record = {
      schema: SCHEMA, recordKind: 'delayed_reward', capturedAt: new Date().toISOString(),
      source: String(source), businessUnit, rewardHorizon: String(rewardHorizon),
      ...(Object.hasOwn(outcomeSources, source) && { taskSignature: outcomeSources[source].taskSignature }),
      postKey: postKey == null ? null : sha256Hex(String(postKey)),
      seed: sha256Hex(String(rewardSeed)), traceSeed: sha256Hex(String(traceSeed || rewardSeed)),
      trace_id: deterministicUuid(`trace:${traceSeed || rewardSeed}`), reward_id: deterministicUuid(`reward:${rewardSeed}`),
      // 비교 기준이 없으면 null — 0으로 채우면 「성과 0」과 「모름」이 섞인다
      rawOutcomeValue: rawOutcomeValue == null ? null : finite(rawOutcomeValue, null), baseUnhintedScore: Math.max(0, Math.min(10, finite(baseUnhintedScore, 0))),
      penaltyScore: Math.max(0, Math.min(10, finite(penaltyScore, 0))),
      meta: features,
    };
    return track(append(record, target.spoolDir));
  } catch (error) {
    return Promise.resolve({ ok: false, reason: error?.code ?? 'CAPTURE_FAILED' });
  }
}

// 관측한 결과의 메뉴와 업무를 고정한다. 외부 모델의 판단이나 임의 본문은 받지 않는다.
const outcomeSources = Object.freeze(Object.fromEntries([
  ['internal-comment-outcome', 'fluency.sns_comment.triage', 'MARKETING', 'AUTOMATION_ZERO_FAULT',
    ['auto_reply', 'spam_deleted', 'escalated', 'hold_review'], ['platform', 'lang', 'category', 'isChildReply']],
  ['internal-locale-publish', 'fluency.locale_prefilter.verdict', 'CONTENTS', 'AUTOMATION_ZERO_FAULT',
    ['pass', 'needs_fix'], ['lang', 'category']],
  ['internal-tip-outcome', 'motif.tip_triage.verdict', 'SHIFT', 'D14_FEATURE_OUTCOME',
    ['draft', 'record', 'reject'], ['category', 'bucket']],
].map(([provider, taskSignature, businessUnit, rewardHorizon, choices, keys]) => [provider, Object.freeze({
  taskSignature, businessUnit, rewardHorizon, candidateActions: Object.freeze(choices), keys: Object.freeze(keys),
})])));

function captureOutcomePair({ provider, features, verdict, seed, baseUnhintedScore, penaltyScore = 0, spoolDir } = {}) {
  // 바깥 약속도 추적해야 첫 쓰기와 두 번째 쓰기 사이에 flush가 끝나지 않는다.
  return track((async () => {
    if (!Object.hasOwn(outcomeSources, provider) || typeof provider !== 'string') return { ok: false };
    const { taskSignature, businessUnit, rewardHorizon, candidateActions, keys } = outcomeSources[provider];
    if (!candidateActions.includes(verdict) || !seed || ![baseUnhintedScore, penaltyScore].every(
      n => Number.isFinite(n) && n >= 0 && n <= 1)) return { ok: false };
    const stateSnapshot = {};
    for (const key of keys) {
      const value = features?.[key];
      const flag = key === 'isChildReply';
      if (flag ? typeof value !== 'boolean' : !closedToken(key, value)) return { ok: false };
      stateSnapshot[key] = flag ? value : postToken(value);
    }
    const common = { spoolDir, source: provider, businessUnit, taskSignature };
    const trace = await captureDecisionTrace({ ...common, provider, executionLayer: 'L0_CODE',
      stateSnapshot, candidateActions, chosenAction: { verdict }, seed, privateSeed: true });
    if (!trace?.ok || trace.skipped) return trace;
    // 드레인은 보상 시드가 부모 시드와 다를 때만 기존 결정에 보상을 잇는다.
    return captureDelayedReward({ ...common, rewardHorizon, traceSeed: seed, seed: `outcome:${seed}`,
      rawOutcomeValue: baseUnhintedScore, baseUnhintedScore, penaltyScore });
  })());
}

/** 시험 · 짧게 끝나는 CLI용 — 아직 쓰는 중인 포집을 모두 기다린다(던지지 않는다) */
async function flushLearningCaptures() {
  while (pending.size) await Promise.allSettled([...pending]);
}

module.exports = { capturePrivateDecision, safeAsciiToken, captureTasteDiff, captureDecisionTrace, captureDelayedReward,
  postRewardFeatures, postRewardFormats, closedToken, postCohort, outcomeSources, captureOutcomePair,
  delayedRewardVerdict, deterministicUuid, signatureSlug, flushLearningCaptures, SCHEMA, NAMESPACE };
