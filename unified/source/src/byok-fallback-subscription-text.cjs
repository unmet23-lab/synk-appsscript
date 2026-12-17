'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {employeeEnv, native} = require('./office-task-runtime.cjs');
const {claudeSchemaTurn, claudeAccount} = require('./office-schema-turn.cjs');
const {withSchemaAccount} = require('./office-task-codex.cjs');
const {maskProviderResult} = require('./byok-fallback-vault.cjs');
const {normalizeSubscriptionStatus} = require('./byok-fallback-status.cjs');

const services = new Map([['claude','claude'], ['openai','gpt'], ['gemini','gemini']]);
const providers = new Map([...services].map(([provider, service]) => [service, provider]));
const schema = {type:'object', properties:{answer:{type:'string'}}, required:['answer'], additionalProperties:false};
const codes = {ai:'SUBSCRIPTION_FAILED', fence:'SUBSCRIPTION_UNVERIFIED', timeout:'SUBSCRIPTION_TIMEOUT'};
const error = code => Object.assign(new Error(code), {code});
const knownErrors = new Set(['LOGIN','LIMIT','CANCELLED','NO_CLI','FEATURE_EXTRA_USAGE',
  'SUBSCRIPTION_UNVERIFIED','SUBSCRIPTION_FAILED','SUBSCRIPTION_TIMEOUT','SUBSCRIPTION_BILLING_UNVERIFIED','AUTH_CHANGED']);
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) && !/sk-|AIza/i.test(value);

// The native Gemini CLI cannot attest the active billing identity before a prompt.
function supportsNativeSubscriptionText(provider) {
  return provider === 'claude' || provider === 'openai';
}

function subscriptionTextEnv(source) {
  const cleaned = employeeEnv(source);
  for (const name of Object.keys(cleaned)) {
    if (/^(?:ANTHROPIC_|CLAUDE_|CODEX_|OPENAI_|GEMINI_|GOOGLE_|AGY_|ANTIGRAVITY_|AWS_|AZURE_)/i.test(name)) delete cleaned[name];
  }
  return cleaned;
}

function observationFor(scope, row, result, now) {
  const stateAt = now();
  const base = {...scope, service:services.get(scope.provider), source:'auto', stateAt};
  if (!row || row.id !== scope.accountId || row.source !== 'auto' || row.service !== base.service) {
    return {...base, state:'unknown'};
  }
  if (result?.state !== 'ok') return {...base, state:result?.state ?? 'unknown'};
  const email = String(row.email || '').toLowerCase();
  if (!email || result.email?.toLowerCase() !== email) return {...base, state:'elsewhere'};
  const {transportOk, codexSnapshot, geminiGroups} = result.byok ?? {};
  return {...base, state:'ok', transportOk:transportOk === true, loginUntil:result.loginUntil ?? row.loginUntil,
    live:result.live, ...(codexSnapshot ? {codexSnapshot} : {}), ...(geminiGroups ? {geminiGroups} : {})};
}

// The settlement fields the renderer needs for a paid answer. Absent fields stay absent.
function byokDetails(routed) {
  const details = {};
  if (Number.isSafeInteger(routed.chargedMicros) && routed.chargedMicros >= 0) details.chargedMicros = routed.chargedMicros;
  if (routed.settlementPending === true) details.settlementPending = true;
  if (routed.estimatedAtCeiling === true) details.estimatedAtCeiling = true;
  if (routed.meterOverrun === true) details.meterOverrun = true;
  if (typeof routed.reason === 'string') details.reason = routed.reason;
  return details;
}

function tracksService(context, service) {
  const provider = providers.get(service);
  return !!context && !!provider && context.tracksProvider?.(provider) !== false;
}

function publishBoardRead(context, row, result, now) {
  try {
    const provider = providers.get(row?.service);
    if (!tracksService(context, row?.service) || !context.isCurrent() || !context.memberId) return;
    const scope = {provider, memberId:context.memberId, accountId:row.id};
    Promise.resolve(context.recordObservation(scope, observationFor(scope, row, result, now))).catch(() => {});
  } catch { /* A busy BYOK store must not interrupt the subscription board. */ }
}

function createSubscriptionText({rows, readConfirmed, detectTools, runtime, root, homeEnv, platform, env, spawn, now}) {
  function selected(scope) {
    return rows().find(row => row.id === scope.accountId && row.source === 'auto' && row.service === services.get(scope.provider));
  }
  function sameAccount(scope, expected) {
    const row = selected(scope);
    return !!row && !!expected && row.folder === expected.folder && row.email?.toLowerCase() === expected.email?.toLowerCase();
  }
  async function read(scope) {
    const original = selected(scope);
    const row = original && {...original};
    const isAccountCurrent = () => sameAccount(scope, row);
    if (!row) return {observation:observationFor(scope, null, null, now), isAccountCurrent};
    await detectTools();
    const result = await readConfirmed({...row, byokRead:true});
    if (!isAccountCurrent()) {
      return {observation:observationFor(scope, row, {state:'elsewhere'}, now), isAccountCurrent};
    }
    const observation = observationFor(scope, row, result, now);
    const proof = observation.state === 'ok' && observation.transportOk ? {
      folder:row.folder, email:row.email?.toLowerCase(), workspace:result?.byok?.workspace, processTag:result?.byok?.processTag
    } : null;
    return {observation, proof, isAccountCurrent};
  }

  async function runSubscription({scope, text, isCurrent, proof, evidence}) {
    if (!proof?.email || !supportsNativeSubscriptionText(scope.provider) ||
        normalizeSubscriptionStatus({provider:scope.provider, observation:evidence, now:now()}).kind !== 'healthy') {
      throw error('SUBSCRIPTION_UNVERIFIED');
    }
    const valid = () => isCurrent() && sameAccount(scope, proof);
    if (!valid()) throw error('AUTH_CHANGED');
    const service = services.get(scope.provider);
    const childEnv = {...subscriptionTextEnv(env), ...homeEnv(service, proof.folder)};
    const file = platform === 'win32' ? await native(service === 'gpt' ? 'codex' : service, childEnv) : runtime.tools?.[service]?.path;
    if (!file || !path.isAbsolute(file)) throw error('NO_CLI');
    const signal = AbortSignal.timeout(100_000);
    const cwd = await fs.mkdtemp(path.join(root, 'text-'));
    try {
      let result;
      if (scope.provider === 'claude') {
        if (!proof.processTag) throw error('SUBSCRIPTION_UNVERIFIED');
        const verifyAccount = async () => {
          let tag;
          const current = await claudeAccount({file, cwd, env:childEnv, signal, safeMode:true, onProcessTag:value => {tag = value;}});
          if (!current || tag !== proof.processTag) throw error('LOGIN');
          if (!valid()) throw error('AUTH_CHANGED');
        };
        await verifyAccount();
        result = await claudeSchemaTurn({file, cwd, env:childEnv, spawn, signal, prompt:text, schema, codes,
          safeMode:true, processTag:proof.processTag, verifyAccount});
      } else {
        if (!proof.workspace) throw error('SUBSCRIPTION_UNVERIFIED');
        const spec = {id:randomUUID(), cwd, subscriptionIdentity:{email:proof.email, workspace:proof.workspace}};
        result = await withSchemaAccount(spec, {signal, checkpoint:valid}, {file, env:childEnv, spawn},
          ask => ask(text, schema, {allow:valid}), codes);
      }
      if (!valid()) throw error('AUTH_CHANGED');
      return result?.answer;
    } finally { await fs.rmdir(cwd).catch(() => {}); }
  }

  async function askText(input, ctx = {}) {
    const {provider, accountId, requestId, text} = input ?? {};
    const {memberId, isCurrent, recordObservation, runFallback} = ctx;
    const scope = {memberId, provider, accountId};
    if (!services.has(provider) || !id(accountId) || !id(requestId) || !id(memberId) ||
        typeof text !== 'string' || !text.trim() || text.length > 8000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) {
      return {ok:false, code:'INVALID_REQUEST'};
    }
    try {
      if (!isCurrent()) return {ok:false, code:'AUTH_CHANGED'};
      // The overrides live in the trusted main process only. The renderer supplies just the four input fields.
      let receipt;
      try { receipt = ctx.readObservation ? {observation:await ctx.readObservation(scope)} : await read(scope); }
      catch {
        if (isCurrent()) await recordObservation(scope, {...scope, service:services.get(provider), state:'error', stateAt:now()});
        return {ok:false, code:'SUBSCRIPTION_FAILED'};
      }
      if (!isCurrent()) return {ok:false, code:'AUTH_CHANGED'};
      if (receipt.observation?.memberId !== memberId || receipt.observation?.accountId !== accountId ||
          receipt.observation.service !== services.get(provider)) return {ok:false, code:'SUBSCRIPTION_UNVERIFIED'};
      const recorded = await recordObservation(scope, receipt.observation);
      if (recorded === false) return {ok:false, code:'SUBSCRIPTION_UNVERIFIED'};
      if (!isCurrent()) return {ok:false, code:'AUTH_CHANGED'};
      const routed = await runFallback({provider, accountId, requestId, payload:{text}, isAccountCurrent:receipt.isAccountCurrent});
      if (!isCurrent()) return {ok:false, code:'AUTH_CHANGED'};
      if (routed?.route === 'blocked') {
        // A send whose cost could not be written must not look like a plain retry case.
        return {ok:false, code:routed.reason, ...(routed.settlementPending === true ? {settlementPending:true} : {})};
      }
      if (routed?.route !== 'byok' && routed?.route !== 'subscription') return {ok:false, code:'SUBSCRIPTION_UNVERIFIED'};
      const value = routed.route === 'byok' ? routed.value :
        await (ctx.runSubscription || runSubscription)({scope, text, requestId, isCurrent, proof:receipt.proof, evidence:receipt.observation});
      if (!isCurrent()) return {ok:false, code:'AUTH_CHANGED'};
      const paid = routed.route === 'byok' ? byokDetails(routed) : {};
      if (typeof value !== 'string' || !value.trim() || value.length > 256 * 1024) {
        // A paid empty answer still reports its cost and settlement state.
        return {ok:false, code:'SUBSCRIPTION_FAILED', ...paid};
      }
      // Answers lose key material only; ordinary words such as "SK-Hynix" stay intact.
      return {ok:true, route:routed.route, value:maskProviderResult(value), ...paid};
    } catch (err) {
      return {ok:false, code:knownErrors.has(err?.code) ? err.code : 'SUBSCRIPTION_FAILED'};
    }
  }
  return {askText};
}

module.exports = {createSubscriptionText, publishBoardRead, subscriptionTextEnv, tracksService, supportsNativeSubscriptionText};
