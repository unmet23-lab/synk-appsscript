'use strict';
/*
 * 솔리오 디자인실 멀티모델 실행기(설계 2.2 (4), 2026-12-08). 설치판 · 개발판 구분 없이 로그인 회원 모두에게 돈다.
 * - 1순위: 이 PC의 공식 구독 CLI(claude · codex). candidatePaths로 찾고 도구 없는 JSON 차례(claudeSchemaTurn · withSchemaAccount)로 돌린다.
 *   기존 구독 한도를 쓰고 추가 API 과금은 없다.
 * - 2순위: 회원이 등록한 BYOK 키(claude · openai · gemini). byokApp.runDesignTask만 부른다. 평문 키는 이 파일에 오지 않는다.
 * - 교차 심판: 작성한 회사와 다른 회사가 있으면 그 회사가 심판, 한 회사뿐이면 같은 회사의 분리 심판 턴.
 * - deps로 CLI 찾기 · 실행, BYOK를 바꿔 끼울 수 있다(시험).
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const CLI = Object.freeze(['claude', 'codex']);
const BYOK = Object.freeze(['claude', 'openai', 'gemini']);
const IMAGE = Object.freeze(['openai', 'gemini']);
const VENDOR = Object.freeze({'cli:claude': 'anthropic', 'cli:codex': 'openai', 'byok:claude': 'anthropic', 'byok:openai': 'openai', 'byok:gemini': 'google'});
const AUTH_STOP = new Set(['AUTH_CHANGED', 'account_changed', 'authentication_required']);
// GH1: BYOK 모드에서 다음 유료 공급자로 넘어가도 이중 과금 위험이 없는 사전 거절 · 무과금 확정 코드
const BYOK_RETRYABLE_PRE_SEND = new Set([
  'key_unavailable', 'consent_or_budget_missing', 'unsupported_provider',
  'daily_budget', 'monthly_budget', 'reservation_refused', 'reservation_unavailable',
  'invalid_key', 'insufficient_quota', 'payment_required', 'circuit_open',
  'policy_changed', 'reservation_period_changed', 'NO_BYOK',
]);
const NOTICE = Object.freeze({
  cli: '연결된 구독 도구로 실행합니다.',
  byok: '로컬 구독 도구가 없어 등록된 본인 API 키로 실행합니다. 설정한 예산 한도 안에서 사용됩니다.',
  byokExplicit: '연결한 API 키로 실행합니다. 설정한 예산 한도 안에서 사용됩니다.',
  none: '시안을 만들 AI 도구가 연결되어 있지 않습니다. 구독 방에서 도구를 로그인하거나 본인 API 키를 등록해 주세요.',
});
const codes = {ai: 'AI', fence: 'AI_FENCE', timeout: 'TIMEOUT'};
const fail = code => Object.assign(new Error(code), {code});
const ISCURRENT_POLL_MS = 250;

/* 이 PC의 공식 구독 CLI 실행 파일 */
function findCli(bin, {platform = process.platform, env = process.env, home = os.homedir()} = {}) {
  const {candidatePaths} = require('./subscription-common.cjs');
  for (const file of candidatePaths(bin, {platform, env, home})) {
    try { if (fs.statSync(file).isFile()) return file; } catch { /* next */ }
  }
  return null;
}

/*
 * 기본 CLI 실행기: 도구 없는 JSON 차례 하나.
 * GD4: 임시 폴더를 만든(비동기) 직후 spawn 전에 isCurrent()를 다시 보고, 실행 중에도 짧은 주기로 isCurrent()를 살펴
 * false가 되면 AbortController로 자식 프로세스를 바로 멈춘다. 부른 쪽이 넘긴 signal도 함께 잇는다.
 */
async function defaultRunCli({provider, file, prompt, schema, isCurrent, env = process.env, platform = process.platform, timeoutMs = 300_000, signal: outer = null, pollMs = ISCURRENT_POLL_MS, deps = {}}) {
  const spawn = deps.spawn || require('node:child_process').spawn;
  const {subscriptionTextEnv} = require('./byok-fallback-subscription-text.cjs');
  const childEnv = subscriptionTextEnv(env);
  const current = () => { try { return isCurrent() === true; } catch { return false; } };
  if (!current()) throw fail('AUTH_CHANGED');
  if (outer?.aborted) throw fail('CANCELLED');
  const cwd = await fsp.mkdtemp(path.join(os.tmpdir(), 'solio-design-'));
  const ctrl = new AbortController();
  const onOuter = () => ctrl.abort();
  let poll = null;
  try {
    // 비동기 mkdtemp 사이 로그인이 바뀌었으면 spawn · stdin 쓰기 전에 멈춘다
    if (!current()) throw fail('AUTH_CHANGED');
    if (outer?.aborted) throw fail('CANCELLED');
    outer?.addEventListener?.('abort', onOuter, {once: true});
    poll = setInterval(() => { if (!current()) ctrl.abort(); }, Math.max(20, pollMs));
    poll.unref?.();
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(timeoutMs + 5000)]);
    if (provider === 'claude') {
      const run = deps.claudeSchemaTurn || require('./office-schema-turn.cjs').claudeSchemaTurn;
      return await run({file, cwd, env: childEnv, spawn, signal, prompt, schema, codes, timeoutMs, platform});
    }
    const withSchemaAccount = deps.withSchemaAccount || require('./office-task-codex.cjs').withSchemaAccount;
    return await withSchemaAccount({id: randomUUID(), cwd}, {signal, checkpoint: () => current()}, {file, env: childEnv, spawn},
      ask => ask(prompt, schema), codes);
  } catch (e) {
    if (ctrl.signal.aborted && !current()) throw fail('AUTH_CHANGED');
    if (outer?.aborted || e?.code === 'CANCELLED' || e?.name === 'AbortError') throw fail('CANCELLED');
    throw e;
  } finally {
    if (poll) clearInterval(poll);
    outer?.removeEventListener?.('abort', onOuter);
    await fsp.rm(cwd, {recursive: true, force: true}).catch(() => {});
  }
}

/* BYOK 글 답에서 JSON 한 덩이를 꺼낸다(GF7: 원문 JSON.parse 먼저 시도 후 코드 울타리 처리) */
function parseJsonText(text) {
  const s = String(text || '').trim();
  if (!s) throw fail('AI_FORMAT');
  const asObj = raw => {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch { return null; }
  };
  if (s.startsWith('{') && s.endsWith('}')) {
    const direct = asObj(s);
    if (direct) return direct;
  }
  const outer = /^```(?:json)?\s*\r?\n?([\s\S]*)\r?\n?```$/i.exec(s);
  if (outer) {
    const parsed = asObj(outer[1].trim());
    if (parsed) return parsed;
  }
  const start = s.indexOf('{'), end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const parsed = asObj(s.slice(start, end + 1));
    if (parsed) return parsed;
  }
  for (const m of s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const body = m[1].trim();
    const a = body.indexOf('{'), b = body.lastIndexOf('}');
    if (a >= 0 && b > a) {
      const parsed = asObj(body.slice(a, b + 1));
      if (parsed) return parsed;
    }
  }
  throw fail('AI_FORMAT');
}

/* 아주 작은 JSON 스키마 검사(type · required · properties · additionalProperties · items · enum · minLength · maxLength · min/max · maxItems) */
function matchesSchema(value, schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 12) return true;
  const t = schema.type;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (t === 'object' && !isObj(value)) return false;
  if (t === 'array' && !Array.isArray(value)) return false;
  if (t === 'string' && typeof value !== 'string') return false;
  if (t === 'integer' && !Number.isInteger(value)) return false;
  if (t === 'number' && !(typeof value === 'number' && Number.isFinite(value))) return false;
  if (t === 'boolean' && typeof value !== 'boolean') return false;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  // GG6: JSON Schema 문자열 길이(minLength · maxLength)는 UTF-16 코드 단위가 아니라 유니코드 코드 포인트 수로 센다
  if (typeof value === 'string' && (Number.isInteger(schema.minLength) || Number.isInteger(schema.maxLength))) {
    let len = 0;
    for (const _ of value) len++;
    if (Number.isInteger(schema.minLength) && len < schema.minLength) return false;
    if (Number.isInteger(schema.maxLength) && len > schema.maxLength) return false;
  }
  if (typeof value === 'number' && ((Number.isFinite(schema.minimum) && value < schema.minimum) || (Number.isFinite(schema.maximum) && value > schema.maximum))) return false;
  if (isObj(value)) {
    for (const k of Array.isArray(schema.required) ? schema.required : []) if (!Object.hasOwn(value, k)) return false;
    const props = isObj(schema.properties) ? schema.properties : {};
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(props, k)) { if (!matchesSchema(v, props[k], depth + 1)) return false; }
      else if (schema.additionalProperties === false) return false;
    }
  }
  if (Array.isArray(value)) {
    if (Number.isInteger(schema.maxItems) && value.length > schema.maxItems) return false;
    if (schema.items) for (const v of value) if (!matchesSchema(v, schema.items, depth + 1)) return false;
  }
  return true;
}

function detectRuntime({subscriptions = null, byokApp = null, deps = {}} = {}) {
  const find = deps.findCli || (bin => findCli(bin, deps));
  const cliProviders = [];
  for (const bin of CLI) {
    let file = null;
    try { file = find(bin); } catch { file = null; }
    // 구독 판이 「로그인 필요」로 본 도구는 빼고, 모르면 실행 파일이 있는 것으로 본다
    let off = false;
    try { off = typeof subscriptions?.isLoggedOut === 'function' && subscriptions.isLoggedOut(bin) === true; } catch { off = false; }
    if (file && !off) cliProviders.push(bin);
  }
  let byokProviders = [];
  try { byokProviders = (typeof byokApp?.designProviders === 'function' ? byokApp.designProviders() : []).filter(p => BYOK.includes(p)); } catch { byokProviders = []; }
  const imageProviders = byokProviders.filter(p => IMAGE.includes(p));
  const mode = cliProviders.length ? 'cli' : byokProviders.length ? 'byok' : 'none';
  return {cliProviders, byokProviders, imageProviders, mode, notice: NOTICE[mode]};
}

/*
 * 고른 실행 길의 후보 순서. preferred: auto | claude | codex | byok | byok:<공급자>
 * GD2: 회원이 구독 도구(claude · codex)를 고르면 구독 도구끼리만 돈다(유료 API 키로 몰래 넘어가지 않는다).
 * auto는 구독 도구가 하나라도 있으면 구독 도구만, 전혀 없을 때만 사전 안내 후 API 키를 쓴다.
 */
function candidatesFor(runtime, preferred = 'auto', lockedMode = null) {
  const cli = runtime.cliProviders.map(p => ({mode: 'cli', provider: p}));
  const byok = runtime.byokProviders.map(p => ({mode: 'byok', provider: p}));
  if (lockedMode === 'cli') return CLI.includes(preferred) ? [...cli.filter(c => c.provider === preferred), ...cli.filter(c => c.provider !== preferred)] : cli;
  if (lockedMode === 'byok') {
    if (typeof preferred === 'string' && preferred.startsWith('byok:')) return byok.filter(c => c.provider === preferred.slice(5));
    return byok;
  }
  if (preferred === 'byok') return byok;
  if (typeof preferred === 'string' && preferred.startsWith('byok:')) return byok.filter(c => c.provider === preferred.slice(5));
  if (CLI.includes(preferred)) return [...cli.filter(c => c.provider === preferred), ...cli.filter(c => c.provider !== preferred)];
  return cli.length ? cli : byok;
}
const vendorOf = c => VENDOR[`${c.mode}:${c.provider}`] || 'unknown';
/* 심판 후보(GH8 · Carbon-G1 · r6 GH2): 구독 도구를 명시 선택했거나 cli 고정 또는 auto에서 구독 도구가 하나라도 있으면 구독 도구만 써 유료 API 키 몰래 과금을 막는다 */
function judgePool(runtime, preferred = 'auto', lockedMode = null) {
  if (lockedMode === 'cli' || CLI.includes(preferred) || (preferred === 'auto' && runtime.cliProviders.length > 0)) return candidatesFor(runtime, preferred, 'cli');
  return [...runtime.cliProviders.map(p => ({mode: 'cli', provider: p})), ...runtime.byokProviders.map(p => ({mode: 'byok', provider: p}))];
}
/* 심판: 작성한 회사와 다른 회사가 있으면 그 회사, 없으면 같은 회사의 분리 턴 */
function pickJudge(runtime, author, preferred = 'auto', lockedMode = null) {
  const all = judgePool(runtime, preferred, lockedMode);
  if (!all.length) return null;
  const authorVendor = author ? vendorOf(author) : null;
  const other = all.find(c => vendorOf(c) !== authorVendor);
  if (other) return {...other, vendor: vendorOf(other), crossVendor: true};
  const sameOne = (author && all.find(c => c.mode === author.mode && c.provider === author.provider)) || all[0];
  return {...sameOne, vendor: vendorOf(sameOne), crossVendor: false};
}
/* GF1 · GH1: 과금이 확인됐거나 BYOK에서 무과금(unbilled:true 또는 전송 전 로컬 거절 코드)이 확정되지 않은 실패는 다음 공급자로 재시도하지 않는다 */
function paidFailure(e, mode = null) {
  if ((Number.isSafeInteger(e?.chargedMicros) && e.chargedMicros > 0)
    || e?.settlementPending === true
    || e?.unbilled === false) return true;
  if (mode === null || mode === 'byok') {
    if (e?.unbilled === true || BYOK_RETRYABLE_PRE_SEND.has(e?.code)) return false;
    return true;
  }
  return false;
}
function billingOf(r) {
  const out = {};
  if (Number.isSafeInteger(r?.chargedMicros) && r.chargedMicros > 0) out.chargedMicros = r.chargedMicros;
  if (r?.settlementPending === true) out.settlementPending = true;
  if (r?.meterOverrun === true) out.meterOverrun = true;
  if (r?.estimatedAtCeiling === true) out.estimatedAtCeiling = true;
  if (typeof r?.requestId === 'string' && r.requestId) out.requestId = r.requestId;
  return out;
}

function createDesignLlm({subscriptions = null, byokApp = null, getByokApp = null, deps = {}, env = process.env, platform = process.platform, home} = {}) {
  const byok = () => (typeof getByokApp === 'function' ? getByokApp() : byokApp);
  const runCli = deps.runCli || defaultRunCli;
  const runtime = () => detectRuntime({subscriptions: typeof subscriptions === 'function' ? subscriptions() : subscriptions, byokApp: byok(),
    deps: {findCli: deps.findCli || (bin => findCli(bin, {platform, env, home: home || os.homedir()}))}});
  const noticeFor = (mode, rt) => (mode === 'byok' && rt.cliProviders.length > 0 ? NOTICE.byokExplicit : NOTICE[mode]);
  async function once(c, {prompt, schema, isCurrent, maxTokens, timeoutMs, signal}) {
    if (!isCurrent()) throw fail('AUTH_CHANGED');
    if (signal?.aborted) throw fail('CANCELLED');
    if (c.mode === 'cli') {
      const file = (deps.findCli || (bin => findCli(bin, {platform, env, home: home || os.homedir()})))(c.provider);
      if (!file) throw fail('NO_CLI');
      const value = await runCli({provider: c.provider, file, prompt, schema, isCurrent, env, platform, ...(timeoutMs ? {timeoutMs} : {}), ...(signal ? {signal} : {})});
      if (!isCurrent()) throw fail('AUTH_CHANGED');
      if (signal?.aborted) throw fail('CANCELLED');
      if (!matchesSchema(value, schema)) throw fail('AI_SCHEMA');
      return {value, chargedMicros: 0};
    }
    const app = byok();
    if (!app?.runDesignTask) throw fail('NO_BYOK');
    const res = await app.runDesignTask({provider: c.provider, kind: 'text', prompt: prompt + '\n\n답은 아래 JSON 스키마를 따르는 JSON 객체 하나만 씁니다. 설명이나 코드 울타리 없이 JSON만 씁니다.\n' + JSON.stringify(schema),
      maxTokens: maxTokens || 16384, isCurrent, schema, ...(timeoutMs ? {timeoutMs} : {}), ...(signal ? {signal} : {})});
    // GD1 · GF6: 보낸 뒤(과금 · 정산 대기 · 한도 초과) 메타를 성공 · 실패 모두에 남긴다
    const billing = billingOf(res);
    if (!isCurrent()) throw Object.assign(fail('AUTH_CHANGED'), billing);
    if (signal?.aborted) throw Object.assign(fail('CANCELLED'), billing);
    if (!res?.ok) {
      // r6 GH3: 재시도 판단 전에 code · reason 양쪽에서 인증 중단 사유를 확인해 AUTH_CHANGED로 즉시 중단한다
      if (AUTH_STOP.has(res?.code) || AUTH_STOP.has(res?.reason)) throw Object.assign(fail('AUTH_CHANGED'), billing);
      const err = Object.assign(fail(res?.code || res?.reason || 'BYOK_FAILED'), billing);
      if (typeof res?.unbilled === 'boolean') err.unbilled = res.unbilled;
      throw err;
    }
    let value;
    try { value = parseJsonText(res.value); } catch (e) { throw Object.assign(e, billing, {unbilled: false}); }
    if (!matchesSchema(value, schema)) throw Object.assign(fail('AI_SCHEMA'), billing, {unbilled: false});
    return {value, ...billing, chargedMicros: res.chargedMicros ?? null};
  }
  /*
   * JSON 차례 하나. 앞 후보가 실패하면(돈이 나가지 않은 실패만) 다음 후보로 넘어간다.
   * 돌려주는 값: {ok, value, mode, provider, vendor, chargedMicros, settlementPending?, meterOverrun?, estimatedAtCeiling?, requestId?} 또는 {ok:false, code}
   */
  async function runJson({prompt, schema, isCurrent = () => true, preferred = 'auto', only = null, lockedMode = null, maxTokens, timeoutMs, signal} = {}) {
    if (typeof prompt !== 'string' || !prompt.trim() || !schema) return {ok: false, code: 'VALUE'};
    const rt = runtime();
    // r6 GH2: 요청 시작 시 고정한 실행 모드(cli · byok)를 유지해 도중 구독 이탈 시 BYOK로 몰래 전환하지 않는다
    const list = only
      ? ((lockedMode === 'cli' && only.mode !== 'cli') || (only.mode === 'cli' && !rt.cliProviders.includes(only.provider)) ? [] : [only])
      : candidatesFor(rt, preferred, lockedMode);
    if (!list.length) return {ok: false, code: 'NO_AI', notice: NOTICE.none};
    let last = 'NO_AI';
    for (const c of list) {
      try {
        const out = await once(c, {prompt, schema, isCurrent, maxTokens, timeoutMs, signal});
        return {
          ok: true, value: out.value, mode: c.mode, provider: c.provider, vendor: vendorOf(c),
          chargedMicros: out.chargedMicros,
          ...(out.settlementPending === true ? {settlementPending: true} : {}),
          ...(out.meterOverrun === true ? {meterOverrun: true} : {}),
          ...(out.estimatedAtCeiling === true ? {estimatedAtCeiling: true} : {}),
          ...(out.requestId ? {requestId: out.requestId} : {}),
          notice: noticeFor(c.mode, rt),
        };
      } catch (e) {
        last = e?.code || 'AI';
        const billing = billingOf(e);
        if (last === 'CANCELLED' || e?.name === 'AbortError') {
          if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED', ...billing};
          return {ok: false, code: 'CANCELLED', ...billing};
        }
        if (AUTH_STOP.has(last) || AUTH_STOP.has(e?.reason)) return {ok: false, code: 'AUTH_CHANGED', ...billing};
        // GD1 · GF1: 보낸 뒤 실패(비용이 0원이라고 확인되지 않음)는 다른 유료 길로 다시 보내지 않는다
        if (paidFailure(e, c.mode)) return {ok: false, code: last, ...billing};
        if (only) break;
      }
    }
    return {ok: false, code: last};
  }
  /* GD2 · GF18: 고른 preferred의 실제 실행 길(작성 + 심판)을 그대로 안내한다 */
  function describe({preferred = 'auto'} = {}) {
    const rt = runtime();
    const list = candidatesFor(rt, preferred);
    const mode = list.length ? list[0].mode : 'none';
    const judge = list.length ? pickJudge(rt, list[0], preferred) : null;
    const judgeNotice = judge && judge.mode !== mode ? (judge.mode === 'byok' ? '교차 점검에는 연결한 API 키를 씁니다.' : '교차 점검에는 연결된 구독 도구를 씁니다.') : '';
    return {mode, preferred, cliProviders: rt.cliProviders, byokProviders: rt.byokProviders, imageProviders: rt.imageProviders,
      candidates: list.map(c => ({mode: c.mode, provider: c.provider})), judge: judge ? {mode: judge.mode, provider: judge.provider, crossVendor: judge.crossVendor} : null,
      notice: [noticeFor(mode, rt), judgeNotice].filter(Boolean).join(' ')};
  }
  return {runJson, describe, runtime, pickJudge: (author, preferred = 'auto', lockedMode = null) => pickJudge(runtime(), author, preferred, lockedMode), candidatesFor: (pref, lockedMode = null) => candidatesFor(runtime(), pref, lockedMode)};
}

module.exports = {createDesignLlm, detectRuntime, candidatesFor, pickJudge, findCli, parseJsonText, matchesSchema, defaultRunCli, paidFailure, vendorOf, NOTICE, CLI, BYOK, IMAGE};
