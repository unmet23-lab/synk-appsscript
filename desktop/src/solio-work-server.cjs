'use strict';

const WORK_URL = 'https://workspace.synk.im/api/native/solio/work';
const MAX_BYTES = 1024 * 1024;
const fail = code => Object.assign(new Error(code), {code});
const errors = new Map([
  ['401 AUTH_REQUIRED', 'LOGIN'], ['403 CLIENT_FORBIDDEN', 'LOGIN'], ['403 ACCOUNT_UNAVAILABLE', 'LOGIN'],
  ['403 CLOSED', 'CLOSED'], ['403 NOT_IN_PLAN', 'CLOSED'], ['503 NOT_CONFIGURED', 'CLOSED'],
  ['409 STALE', 'STALE'], ['413 TOO_LONG', 'INPUT'], ['400 INVALID_INPUT', 'INPUT'], ['502 PROVIDER', 'PROVIDER'],
]);

function isIso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return false;
  const day = value.slice(0, 10), midnight = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(Date.parse(value)) && Number.isFinite(midnight) && new Date(midnight).toISOString().startsWith(day);
}

async function readLimited(response) {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text) > MAX_BYTES) throw fail('NETWORK');
    return text;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > MAX_BYTES) throw fail('NETWORK');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

function answered(data) {
  if (data.ok === false && isIso(data.later)) return {ok: false, later: data.later};
  if (data.ok !== true || !data.answer || typeof data.answer !== 'object' || Array.isArray(data.answer)) throw fail('NETWORK');
  return {ok: true, answer: data.answer};
}

function createWorkServer({getAccessToken, fetcher, url = WORK_URL} = {}) {
  async function call(op, fields, {signal, guard = () => true} = {}) {
    if (signal?.aborted) throw fail('CANCELLED');
    if (url !== WORK_URL || typeof fetcher !== 'function') throw fail('NETWORK');
    const timeout = AbortSignal.timeout({ask: 120000, now: 30000}[op] ?? 20000);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    function check() {
      if (signal?.aborted) throw fail('CANCELLED');
      if (timeout.aborted) throw fail('NETWORK');
      if (!guard()) throw fail('AUTH_CHANGED');
    }
    // 토큰을 기다리는 동안에는 fetch가 취소 신호를 받을 수 없다.
    let stop;
    const cancelled = new Promise((resolve, reject) => {
      stop = () => reject(fail(signal?.aborted ? 'CANCELLED' : 'NETWORK'));
      combined.addEventListener('abort', stop, {once: true});
    });
    try {
      return await Promise.race([send(op, fields, combined, check), cancelled]);
    } finally {
      combined.removeEventListener('abort', stop);
    }
  }
  async function send(op, fields, signal, check) {
    let token;
    try { token = await getAccessToken(); } catch { throw fail('LOGIN'); }
    check();
    if (typeof token !== 'string' || !token || token.length > 16384 || /\s/.test(token)) throw fail('LOGIN');
    let response, text;
    try {
      response = await fetcher(url, {
        method: 'POST', redirect: 'error', credentials: 'omit', signal,
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
        body: JSON.stringify({version: 1, op, ...fields}),
      });
      signal.throwIfAborted();
      text = await readLimited(response);
    } catch {
      check();
      throw fail('NETWORK');
    }
    check();
    let data;
    try { data = JSON.parse(text); } catch { throw fail('NETWORK'); }
    if (!response.ok) {
      const code = data?.error?.code;
      throw fail(typeof code === 'string' && errors.get(response.status + ' ' + code) || 'NETWORK');
    }
    if (data?.version !== 1) throw fail('NETWORK');
    return data;
  }
  return {
    async status(level, options) {
      const data = await call('status', {level}, options);
      const {open, plan, top, slot, next, run, now} = data;
      if (open === false) return {open};
      if (open !== true || typeof plan !== 'string' || !plan || !Number.isInteger(top) || top < 1 ||
          !Number.isInteger(data.level) || data.level < 1 || data.level > top ||
          typeof slot !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d$/.test(slot) ||
          !isIso(next) || !isIso(now) || !Object.hasOwn(data, 'run')) throw fail('NETWORK');
      // 이대로면 이번 달 포함된 양의 몇 %인가(2단계 설계 10장). 꼴이 맞을 때만 싣고, 없으면 화면은 그 줄을 세우지 않는다
      const use = data.use && typeof data.use === 'object' && Number.isSafeInteger(data.use.pct) && data.use.pct >= 0 ? {pct: data.use.pct} : null;
      return {open, plan, top, level: data.level, slot, next, run, now, ...(use ? {use} : {})};
    },
    async ask({slot, level, job, store, rows, doc}, options) {
      return answered(await call('ask', {slot, level, job, store, ...(job === 'n1' ? {rows} : {doc})}, options));
    },
    // 손님 문의 하나를 그 자리에서 읽는다. 켜져 있는지부터 묻고, 꺼져 있으면 손님 글을 보내지 않는다.
    // 끄고 켜는 자리는 회사 서버의 solio-plans.mjs(SOLIO_READ) 하나다.
    async now({store, rows, rules, doc}, options) {
      const {open, read} = await call('status', {level: 1}, options);
      if (open !== true || !read || typeof read !== 'object') throw fail('CLOSED');
      return answered(await call('now', {job: 'n3', store, rows, rules, doc}, options));
    },
    async done({slot, level, result, rows}, options) {
      if (!['ok', 'none', 'later', 'failed'].includes(result)) throw fail('INPUT');
      await call('done', {slot, level, result, rows}, options);
    },
  };
}

module.exports = {createWorkServer, isIso};
