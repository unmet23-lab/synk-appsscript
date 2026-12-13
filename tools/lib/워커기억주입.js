'use strict';
/**
 * 워커 지시문에 살아있는 현장 카드를 붙이는 비대기 하드 타임박스 주입기 (설계서 6-1절).
 *
 * - 설치된 worker-memory를 먼저 쓴다. 미설치 또는 off에서는 현장주입.js의 뽑기와 줄글을 별도 스레드에서 실행한다.
 * - `timeoutMs`(기본·상한 180ms) 타이머가 먼저 울리면 `worker.terminate()`를 절대 await 하지 않고
 *   `void worker.terminate().catch(() => {})`만 발행한 뒤 즉시 원본 지시문을 돌려준다.
 *   워커가 동기 블로킹(Atomics.wait·네이티브 I/O)에 묶여 있어도 부모는 ~200ms 안에 복귀한다.
 * - auto에서 실행 중 실패하면 원문을 보존하고 require에서는 원인을 호출자에게 알린다.
 */

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { parseNativeMode, runNativeCommand } = require('./cortex-native-bridge.cjs');
const maskRules = require('../cortex-native/worker-mask.json');

const MAX_TIMEOUT_MS = 180;
const 현장주입경로 = path.join(__dirname, '..', '현장주입.js');

const WORKER_SOURCE = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
try {
  if (workerData.hangMs > 0) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.hangMs);
  }
  const m = require(workerData.modulePath);
  const 옵션 = { 명령: workerData.command, 파일: workerData.files.join(','), 최대: workerData.maxCards, 강제: true };
  if (workerData.cardsRoot) 옵션.뿌리 = workerData.cardsRoot;
  const 카드들 = m.뽑기(옵션);
  let text = m.줄글(카드들);
  if (text) for (const [pattern, replacement, flags = '', keepPattern] of workerData.maskRules) {
    const keep = keepPattern && new RegExp(keepPattern);
    text = text.replace(new RegExp(pattern, 'g' + flags), keep
      ? value => keep.test(value) ? value : replacement
      : replacement);
  }
  parentPort.postMessage({ ok: true, ids: 카드들.map((c) => c.id), text });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.message) || e) });
}
`;

function switchedOff(env = process.env) {
  return env.SYNK_AGENT_LOOP_V1 === 'off' || env.SYNK_FIELD_CARDS === 'off';
}

function nativeTimeout(error) {
  return error?.code === 'CORTEX_NATIVE_TIMEOUT' || /CORTEX_NATIVE_TIMEOUT/.test(String(error?.message || ''));
}

function clampTimeout(timeoutMs) {
  const n = Number(timeoutMs);
  if (!Number.isFinite(n) || n <= 0) return MAX_TIMEOUT_MS;
  return Math.min(n, MAX_TIMEOUT_MS);
}

/**
 * @returns {Promise<{prompt:string, injected:boolean, reason?:string, timedOut?:boolean, elapsedMs:number, cardIds?:string[]}>}
 */
async function injectWorkerMemory(options = {}) {
  const { prompt, command, files, maxCards, cardsRoot, timeoutMs, env = process.env } = options;
  const original = typeof prompt === 'string' ? prompt : '';
  if (switchedOff() || switchedOff(env)) return { prompt: original, injected: false, reason: 'switch_off', elapsedMs: 0 };
  const settings = env === process.env ? env : { ...process.env, ...env };
  const mode = parseNativeMode(settings);
  const limit = clampTimeout(timeoutMs);
  const start = performance.now();
  const elapsedMs = () => Math.round((performance.now() - start) * 10) / 10;
  const failed = (reason) => ({ prompt: original, injected: false, reason, elapsedMs: elapsedMs(),
    ...(reason === 'timeout' && { timedOut: true }) });
  const root = path.resolve(cardsRoot || settings.SYNK_FIELD_CARDS_ROOT || path.join(__dirname, '..', '..'));
  if (mode === 'require' && options.__testModulePath) throw new Error('CORTEX_MEMORY_JS_MODULE_UNSUPPORTED');
  // JS module overrides and synchronous worker stalls exercise the legacy thread itself.
  const legacy = (budget = limit) => injectLegacy({ ...options, cardsRoot: root, timeoutMs: budget });
  if (mode === 'off' || options.__testForceHangMs || options.__testModulePath) return legacy();
  try {
    const frame = await runNativeCommand({
      cmd: 'worker-memory', isMutating: false, workspaceRoot: root, env: settings, timeoutMs: limit,
      payload: {
        __testForceHangMs: options.__testForceHangMs,
        command: String(command || ''), maxCards: Number.isInteger(maxCards) && maxCards > 0 ? maxCards : 5,
        files: (Array.isArray(files) ? files : [files]).filter(x => typeof x === 'string' && x),
      },
      jsFallback: (_, reason, cause) => {
        const remaining = limit - elapsedMs();
        if (remaining <= 0 || nativeTimeout(cause)) return failed('timeout');
        return reason === 'native_runtime_fallback' ? failed('native_runtime_error') : legacy(remaining);
      },
    });
    if (frame.meta.engine === 'js') return frame.result;
    if (elapsedMs() >= limit || frame.error === 'CORTEX_NATIVE_TIMEOUT') throw new Error('CORTEX_NATIVE_TIMEOUT');
    if (!frame.ok || !Array.isArray(frame.result?.cardIds) || typeof frame.result.text !== 'string') {
      throw new Error(frame.error || 'CORTEX_MEMORY_RESPONSE_INVALID');
    }
    const { cardIds, text } = frame.result;
    return { prompt: text ? text + '\n\n' + original : original, injected: Boolean(text), cardIds,
      ...(!text && { reason: 'no_cards' }), elapsedMs: elapsedMs() };
  } catch (err) {
    if (mode === 'require') throw err;
    return failed(nativeTimeout(err) ? 'timeout' : 'native_runtime_error');
  }
}

function injectLegacy({
  prompt,
  command = '',
  files = [],
  maxCards = 5,
  timeoutMs = MAX_TIMEOUT_MS,
  cardsRoot,
  __testForceHangMs = 0,
  __testModulePath,
} = {}) {
  // 비문자열 지시문은 String()으로 바꾸지 않는다(사용자 정의 toString · valueOf가 동기로 오래 돌 수 있다 · r3 GA1 · GA4).
  const original = typeof prompt === 'string' ? prompt : '';
  if (switchedOff()) return Promise.resolve({ prompt: original, injected: false, reason: 'switch_off', elapsedMs: 0 });

  const started = process.hrtime.bigint();
  const elapsed = () => Number(process.hrtime.bigint() - started) / 1e6;
  const limit = clampTimeout(timeoutMs);

  return new Promise((resolve) => {
    let settled = false;
    let worker = null;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (worker) {
        worker.removeAllListeners('message');
        worker.removeAllListeners('error');
        worker.removeAllListeners('exit');
        worker.on('error', () => {});
        // 핵심 불변식: terminate()의 Promise를 기다리지 않는다.
        void worker.terminate().catch(() => {});
      }
      resolve({ ...result, elapsedMs: Math.round(elapsed() * 10) / 10 });
    };

    timer = setTimeout(() => finish({ prompt: original, injected: false, timedOut: true, reason: 'timeout' }), limit);

    try {
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: {
          maskRules, modulePath: __testModulePath || 현장주입경로,
          command: String(command || ''),
          files: (Array.isArray(files) ? files : [files]).filter((x) => typeof x === 'string' && x),
          maxCards: Number.isInteger(maxCards) && maxCards > 0 ? maxCards : 5,
          cardsRoot: cardsRoot ? path.resolve(cardsRoot) : '',
          hangMs: Math.max(0, Number(__testForceHangMs) || 0),
        },
        stdout: true,
        stderr: true,
      });
      worker.unref();
    } catch (e) {
      finish({ prompt: original, injected: false, reason: `worker_start_failed: ${e.message}` });
      return;
    }

    worker.once('message', (msg) => {
      if (!msg || !msg.ok) return finish({ prompt: original, injected: false, reason: `worker_error: ${msg && msg.error}` });
      if (!msg.text) return finish({ prompt: original, injected: false, reason: 'no_cards', cardIds: [] });
      finish({ prompt: `${msg.text}\n\n${original}`, injected: true, cardIds: msg.ids });
    });
    worker.once('error', (e) => finish({ prompt: original, injected: false, reason: `worker_error: ${e && e.message}` }));
    worker.once('exit', (code) => finish({ prompt: original, injected: false, reason: `worker_exit_${code}` }));
  });
}

// ───────────── 3대 주력 워커(오푸스워커 · 원격오푸스워커 · GPT워커) 진입점 도우미 ─────────────

/**
 * 이미 주입된 지시문의 표식. injectWorkerMemory는 현장주입.줄글()의 말머리(CARD_HEADER)로 시작하는 카드 블록을
 * 지시문 맨 앞에 붙인다(카드 블록 + 빈 줄 + 원본). 그래서 표식은 글의 맨 앞(앞 공백 제외)에서만 인식한다 —
 * 본문 중간의 코드 인용 · diff 줄에 같은 문자열이 있어도 이미 주입으로 오판하지 않는다.
 */
const MEMORY_MARKER = '<!-- synk-worker-memory-injected -->';
const CARD_HEADER = '[현장 지식 카드]';
const MAX_PATHS = 20;
const MAX_SCAN_CHARS = 200_000;
const MAX_EXTRA_ITEMS = 500;
const MARKER_SCAN_CHARS = 512;
const TIMER_SLACK_MS = 16;
// 선형 패턴: 고정 접두어 + (구분자 하나 + 조각)의 반복. 구분자는 / 와 \ 를 모두 받아 「tools\lib/워커기억주입.js」 같은 혼용 경로도
// 통째로 잡는다(r3 GA2). 다만 \ 뒤가 리터럴 이스케이프(\n · \r · \t · \' · \" · \\)이고 그 뒤가 끝 · 구분자(/ · \) · 경로 밖 문자이면
// 구분자로 보지 않는다 — 「'tools/a.js\n'」은 tools/a.js에서 끊기고, 「tools\new-tool\index.js」는 \n 뒤에 ew-tool이 이어지므로 경로다.
// 구분자가 조각 문자 클래스에 없고 앞보기는 상수 길이라 역추적 폭발이 없다.
const PATH_PATTERN = /(?:^|[^A-Za-z0-9가-힣._\\/-])((?:tools|packages|experiences|desktop|docs|tests|supabase|src|\.github)(?:(?:\/|\\(?![nrt'"\\](?:$|[^A-Za-z0-9가-힣._-])))[A-Za-z0-9가-힣._-]+)+)/g;

/** 표식은 글 맨 앞에서만 인식하므로 앞 512자만 본다 — 수 MB 지시문에도 상수 시간이다. */
function alreadyInjected(prompt, env = process.env) {
  if (env && env.SYNK_WORKER_MEMORY_INJECTED === '1') return true;
  const s = (typeof prompt === 'string' ? prompt : '').slice(0, MARKER_SCAN_CHARS).trimStart();
  return s.startsWith(CARD_HEADER) || s.startsWith(MEMORY_MARKER);
}

/** 시험 실행기(node --test) 안인가. CODEX_BIN · SYNK_CLAUDE_BIN 단독으로는 시험으로 보지 않는다(운영 실행의 주입을 조용히 끄지 않게). */
function isTestContext(env = process.env) {
  const e = env || {};
  if (e.SYNK_WORKER_MEMORY_FORCE === '1') return false;
  return Boolean(e.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT);
}

/**
 * 저장소 상대 경로 하나를 정리한다 — 절대 경로 · .. · 빈 조각은 버린다(비밀 경로를 바깥으로 넓히지 않는다).
 * 상위 탐색(..)은 끝 문장부호를 떼기 전 원문에서 먼저 본다(「tools/archive/..」가 「tools/archive」로 살아남지 않게).
 * 한글 조사 떼기는 자유 본문에서 뽑은 경로에만 쓴다(명시 인자 docs/2026.1분기 같은 이름은 그대로 둔다).
 * 문자열이 아니면 변환하지 않고 버린다(사용자 정의 toString · valueOf를 부르지 않는다).
 */
function cleanPath(p, { stripKoreanParticle = true } = {}) {
  if (typeof p !== 'string') return '';
  const raw = p.trim();
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(raw)) return '';
  let s = raw.replace(/\\/g, '/');
  while (/[.,;:)\]}>'"\`]$/.test(s)) s = s.slice(0, -1);
  s = s.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!s || s.includes('\0') || s.startsWith('/') || /^[A-Za-z]:/.test(s)) return '';
  const parts = s.split('/');
  if (parts.some((x) => x === '' || x === '.' || x === '..')) return '';
  return stripKoreanParticle ? stripParticle(s) : s;
}

/** 「tools/a.js와」처럼 확장자 뒤에 붙은 한글 조사를 뗀다(끝에서부터 한 글자씩 · 선형). 한글 폴더 이름(docs/현장카드)은 그대로 둔다. */
function stripParticle(s) {
  let end = s.length;
  while (end > 0 && /[가-힣]/.test(s[end - 1])) end -= 1;
  if (end === s.length || end === 0) return s;
  const head = s.slice(0, end);
  const dot = head.lastIndexOf('.');
  const slash = head.lastIndexOf('/');
  if (dot > slash + 1 && /^[A-Za-z0-9]{1,8}$/.test(head.slice(dot + 1))) return head;
  return s;
}

/**
 * 앞 limit자만 남기되, 경계에 걸친 낱말은 통째로 뺀다 — limit 이전의 마지막 공백에서 자른다.
 * 「' '.repeat(limit - 10) + 'tools/a.jsx'」가 tools/a.js로 반쪽 잘려 잡히지 않게 한다(r3 GA3). 공백이 없으면 걸친 낱말 전체를 버린다.
 */
function cutAtWhitespace(s, limit) {
  if (s.length <= limit) return s;
  if (/\s/.test(s[limit])) return s.slice(0, limit);
  let i = limit - 1;
  while (i >= 0 && !/\s/.test(s[i])) i -= 1;
  return s.slice(0, i + 1);
}

/**
 * 경로 수집 본체 — 예외를 삼키지 않는다(prepareWorkerPrompt가 부분 결과 대신 원본으로 돌아가게).
 * 본문은 앞 maxScanChars자까지만 보고, extraPaths · 본문 루프의 매 반복에서 deadlineMs를 넘겼으면 곧바로 { timedOut: true, files: [] }.
 */
function scanPaths(prompt, extraPaths = [], { deadlineMs, maxScanChars = MAX_SCAN_CHARS } = {}) {
  const late = () => Boolean(deadlineMs) && Date.now() >= deadlineMs;
  const out = [];
  const seen = new Set();
  const add = (p, opts) => {
    const c = cleanPath(p, opts);
    if (!c || seen.has(c)) return;
    seen.add(c);
    out.push(c);
  };
  // 배열(또는 문자열 하나)만 본다 — 이터레이터 · toString · valueOf를 부르지 않고 문자열 원소만, 최대 500개까지 색인으로 읽는다(r3 GA1 · GA4).
  const extras = Array.isArray(extraPaths) ? extraPaths : (typeof extraPaths === 'string' ? [extraPaths] : []);
  const n = Math.min(extras.length >>> 0, MAX_EXTRA_ITEMS);
  for (let i = 0; i < n && out.length < MAX_PATHS; i++) {
    if (late()) return { timedOut: true, files: [] };
    const item = extras[i];
    if (typeof item !== 'string') continue;
    add(item, { stripKoreanParticle: false });
  }
  if (late()) return { timedOut: true, files: [] };
  const limit = Number.isFinite(maxScanChars) && maxScanChars > 0 ? maxScanChars : MAX_SCAN_CHARS;
  const text = cutAtWhitespace(typeof prompt === 'string' ? prompt : '', limit);
  const re = new RegExp(PATH_PATTERN.source, 'g');
  let m;
  while (out.length < MAX_PATHS) {
    if (late()) return { timedOut: true, files: [] };
    m = re.exec(text);
    if (m === null) break;
    add(m[1], { stripKoreanParticle: true });
  }
  if (late()) return { timedOut: true, files: [] };
  return { timedOut: false, files: out };
}

/**
 * 지시문 본문의 저장소 상대 경로와 extraPaths를 합쳐 중복 없이 최대 20개 돌려준다. 어떤 입력에도 던지지 않는다(실패 시 빈 배열 · 부분 결과 없음).
 * deadlineMs를 넘기면 배열 대신 { timedOut: true, files: [] }를 돌려준다.
 */
function extractMentionedPaths(prompt, extraPaths = [], options = {}) {
  try {
    const r = scanPaths(prompt, extraPaths, options || {});
    return r.timedOut ? { timedOut: true, files: [] } : r.files;
  } catch { return []; }
}

/**
 * 워커 진입점에서 한 번 부른다. 기본값은 원문 보존이며 require는 주입 실패를 호출자에게 알린다.
 * timeoutMs(상한 180ms)는 전처리(표식 검사 · 경로 추출)까지 포함한 총 대기 상한이다 — 전처리도 같은 마감(deadlineMs)에서 끊긴다.
 * @returns {Promise<{prompt:string, injected:boolean, reason?:string, timedOut?:boolean, elapsedMs:number, cardIds?:string[]}>}
 */
async function prepareWorkerPrompt(options = {}) {
  const startedAt = Date.now();
  let original = '';
  try {
    const p = options && options.prompt;
    // 비문자열은 String()을 부르지 않고 그대로 돌려준다(사용자 정의 toString이 동기로 막지 못하게 · r3 GA1 · GA4).
    if (typeof p !== 'string') return { prompt: p, injected: false, reason: 'non_string_prompt', elapsedMs: 0 };
    original = p;
  } catch { return { prompt: '', injected: false, reason: 'unexpected_error', elapsedMs: 0 }; }
  let requireNative = false;
  let explicitShortLimit = false;
  const skip = (reason) => ({ prompt: original, injected: false, reason, elapsedMs: 0 });
  try {
    // 인자 분해도 try 안에서 한다 — 게터 · 이상한 객체가 던져도 원본으로 돌려준다.
    const {
      command = '', files = [], env = process.env, disable = false, force = false,
      timeoutMs = MAX_TIMEOUT_MS, cardsRoot, __testForceHangMs, __testModulePath,
    } = options || {};
    const e = env || {};
    const deadlineMs = startedAt + clampTimeout(timeoutMs);
    explicitShortLimit = deadlineMs - startedAt <= TIMER_SLACK_MS;
    if (disable === true) return skip('flag_disabled');
    if (alreadyInjected(original, e)) return skip('already_injected');
    if (e.SYNK_AGENT_LOOP_V1 === 'off' || e.SYNK_FIELD_CARDS === 'off') return skip('switch_off');
    if (!force && isTestContext(e)) return skip('test_context');
    requireNative = parseNativeMode(e === process.env ? e : { ...process.env, ...e }) === 'require';
    let scanned;
    try { scanned = scanPaths(original, files, { deadlineMs }); } catch {
      return skip('error');
    }
    if (scanned.timedOut || Date.now() >= deadlineMs) throw new Error('CORTEX_NATIVE_TIMEOUT');
    const mergedFiles = scanned.files;
    // 타이머는 늦게 울 수 있다(Windows 기본 타이머 한 틱 ≈ 15.6ms) — 한 틱을 남겨 두어 총 대기가 상한을 넘지 않게 한다.
    const remainingMs = deadlineMs - Date.now() - TIMER_SLACK_MS;
    if (remainingMs <= 0) throw new Error('CORTEX_NATIVE_TIMEOUT');
    const r = await injectWorkerMemory({
      prompt: original, command, files: mergedFiles, timeoutMs: remainingMs, cardsRoot, env: e,
      maxCards: options.maxCards, __testForceHangMs, __testModulePath,
    });
    if (!r || typeof r.prompt !== 'string') return skip('unexpected_error');
    return r;
  } catch (error) {
    // An explicitly unusable budget still fails in require mode. A slow
    // preprocessor or a late native reply must not prevent worker startup.
    if (nativeTimeout(error) && !(requireNative && explicitShortLimit)) {
      return { ...skip('timeout'), count: 0, timedOut: true, elapsedMs: Date.now() - startedAt };
    }
    if (requireNative) throw error;
    return skip('unexpected_error');
  }
}

module.exports = {
  injectWorkerMemory, MAX_TIMEOUT_MS,
  MEMORY_MARKER, CARD_HEADER, alreadyInjected, isTestContext, cleanPath, extractMentionedPaths, prepareWorkerPrompt,
};
