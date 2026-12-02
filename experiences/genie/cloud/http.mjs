import {
  TASK_KEY_PATTERN, compileAll, createLedger, exportLedger, findForbiddenFields, foldEvents,
} from '../../../packages/genie/src/index.mjs';

const MAX_BODY = 1024 * 1024;
const READS = new Set(['ledger', 'pull', 'backup']);
const WRITES = new Set(['events', 'push', 'import', 'restore', 'reset']);
const GENERATION = new Set(['generate-ab', 'before-after', 'refine', 'proof-task']);
const METHODS = 'GET, POST, OPTIONS';
const HEADERS = 'Authorization, apikey, Content-Type, X-Genie-Owner';
const fail = (status, code) => { throw Object.assign(new Error(code), {status, code}); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function exact(body, allowed) {
  if (!object(body) || Object.keys(body).some(key => !allowed.includes(key))) fail(400, 'INVALID_FIELDS');
}

// Bound depth before invoking the recursive engine validator. Reject strings PostgreSQL jsonb cannot store.
function validateTree(value, depth = 0) {
  if (depth > 24) fail(400, 'INVALID_DEPTH');
  if (typeof value === 'string' && (value.includes('\u0000') || !value.isWellFormed())) fail(400, 'INVALID_TEXT');
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) fail(400, 'INVALID_FIELDS');
      validateTree(key, depth + 1);
      validateTree(value[key], depth + 1);
    }
  }
}

async function readObject(request) {
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?$/i.test(request.headers.get('content-type') ?? '')) {
    fail(415, 'JSON_REQUIRED');
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY) fail(413, 'BODY_TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) fail(400, 'INVALID_JSON');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY) fail(413, 'BODY_TOO_LARGE');
      chunks.push(decoder.decode(value, {stream: true}));
    }
    chunks.push(decoder.decode());
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error.status === 413) throw error;
    fail(400, 'INVALID_UTF8');
  } finally {
    reader.releaseLock();
  }
  let body;
  try { body = JSON.parse(chunks.join('')); } catch { fail(400, 'INVALID_JSON'); }
  if (!object(body)) fail(400, 'INVALID_JSON');
  validateTree(body);
  if (findForbiddenFields(body).length) fail(400, 'FORBIDDEN_FIELD');
  return body;
}

function compileOptions(body) {
  exact(body, ['includeCurrentTask', 'currentTaskKey']);
  if (body.includeCurrentTask !== undefined && typeof body.includeCurrentTask !== 'boolean') fail(400, 'INVALID_OPTIONS');
  if (body.currentTaskKey !== undefined && (typeof body.currentTaskKey !== 'string' || !TASK_KEY_PATTERN.test(body.currentTaskKey))) {
    fail(400, 'INVALID_TASK_KEY');
  }
  return body;
}

function mutation(operation, body) {
  const allowed = {
    events: ['base_rev', 'event', 'channel'], push: ['base_rev', 'events', 'channel'],
    import: ['base_rev', 'events', 'channel'], restore: ['base_rev', 'backup', 'mode', 'channel'], reset: ['base_rev'],
  };
  exact(body, allowed[operation]);
  if (!Number.isSafeInteger(body.base_rev) || body.base_rev < 0) fail(400, 'INVALID_REVISION');
  if (operation === 'events') {
    if (!object(body.event)) fail(400, 'INVALID_EVENT');
    const {event, ...rest} = body;
    return ['push', {...rest, events: [event]}];
  }
  if (operation === 'restore' && (!object(body.backup) || !['merge', 'replace'].includes(body.mode))) fail(400, 'INVALID_BACKUP');
  if (['import', 'push'].includes(operation) && !Array.isArray(body.events)) fail(400, 'INVALID_EVENTS');
  return [operation, body];
}

function cursor(query, operation) {
  if (operation !== 'pull') {
    if (query.size) fail(400, 'INVALID_QUERY');
    return;
  }
  const after = query.get('after_rev');
  if (query.size !== 1 || !/^(?:0|[1-9]\d{0,15})$/.test(after ?? '') || !Number.isSafeInteger(Number(after))) {
    fail(400, 'INVALID_REVISION');
  }
  return Number(after);
}

/** Bind authenticated requests to a short central account transaction. Only that transaction supplies owner. */
export function createGenieHandler({verify, withAccount, generate, origins = ['https://synk.im']}) {
  const allowedOrigins = new Set(origins);
  return async function handle(request) {
    const headers = new Headers({'Cache-Control': 'no-store', 'Vary': 'Origin', 'Content-Type': 'application/json; charset=utf-8'});
    const reply = (status, data) => new Response(JSON.stringify(data), {headers, status});
    try {
      const origin = request.headers.get('origin');
      if (origin !== null) {
        if (!allowedOrigins.has(origin)) fail(403, 'ORIGIN_FORBIDDEN');
        headers.set('Access-Control-Allow-Origin', origin);
      }
      const url = new URL(request.url);
      const operation = /^(?:\/functions\/v1)?\/synk-genie\/([a-z-]+)$/.exec(url.pathname)?.[1];
      if (!READS.has(operation) && !WRITES.has(operation) && !GENERATION.has(operation) && operation !== 'compile') fail(404, 'NOT_FOUND');
      if (request.method === 'OPTIONS') {
        headers.set('Access-Control-Allow-Methods', METHODS);
        headers.set('Access-Control-Allow-Headers', HEADERS);
        return new Response(null, {status: 204, headers});
      }
      if (request.method !== (READS.has(operation) ? 'GET' : 'POST')) fail(405, 'METHOD_NOT_ALLOWED');
      const after = cursor(url.searchParams, operation);
      const identity = await verify(request);
      if (identity.product && identity.product !== 'platform') fail(403, 'PRODUCT_FORBIDDEN');
      const expectedOwner = request.headers.get('x-genie-owner');
      const authorized = action => withAccount(identity, async context => {
        if (expectedOwner !== null && expectedOwner !== context.owner) fail(403, 'OWNER_MISMATCH');
        return action(context);
      });
      const body = request.method === 'POST' ? await readObject(request) : undefined;
      if (GENERATION.has(operation)) {
        // The reservation commits before either model call. On proof comparisons read the guide in that same transaction.
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]);
        const reserve = (calls, limits) => authorized(async ({store, reserveQuota}) => {
          signal.throwIfAborted();
          await reserveQuota(calls, limits);
          return operation === 'before-after' ? {events: (await store.read()).events} : {};
        });
        return reply(200, await generate({operation, body, signal, reserve}));
      }
      return reply(200, await authorized(async ({owner, store}) => {
        if (WRITES.has(operation)) return {owner, ...await store.write(...mutation(operation, body))};
        const options = operation === 'compile' ? compileOptions(body) : null;
        const state = await store.read(after);
        if (operation === 'backup') {
          const backup = JSON.parse(exportLedger(createLedger(state.events), {redactUnsealed: true}));
          return {...backup, owner, reset_rev: state.reset_rev};
        }
        if (options) return {owner, server_rev: state.server_rev, compiled: compileAll(foldEvents(state.events), options)};
        return {owner, ...state};
      }));
    } catch (error) {
      // SQL and provider exceptions can contain bound parameters or echoed prompts.
      if (Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 &&
          /^(?:pair_incomplete:)?[a-z][a-z0-9_]{0,63}$/i.test(error.code ?? '')) return reply(error.status, {error: error.code});
      return reply(500, {error: 'INTERNAL_ERROR'});
    }
  };
}
