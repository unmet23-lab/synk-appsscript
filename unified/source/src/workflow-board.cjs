'use strict';
// 솔리오 「워크플로우」(2026-12-02): 이 PC의 예약 작업 · AI 에이전트 · GitHub 도구 · 허깅페이스 모델을 한 장에 모은 계기판(tools/workflow-board/)을
// 솔리오 방 안에 연다. 이 모듈은 볼 계정 확인, 스캔, 폴더 열기를 맡는다. 화면 자리는 workflow-board-view.cjs가 맡는다.
// - 볼 계정은 「방문자 분석」 · 「계정 건강」과 같은 목록이다(%LOCALAPPDATA%\synk\site-visits\viewers.json의 synk_user_ids, sns-health.cjs).
// - 스캐너와 화면 파일은 저장소 작업본에 있다. 찾는 차례: SYNK_WORKFLOW_BOARD_ROOT → 이 앱을 저장소에서 띄운 때의 저장소 → 운영 사본
//   (%LOCALAPPDATA%\synk\ops\SYNK-appsscript, tools/운영사본.js). 작업본이 없는 PC(설치 앱만 있는 PC)에서는 이 프로그램이 솔리오에 나오지 않는다.
//   서명된 설치 앱(packaged)은 SYNK_WORKFLOW_BOARD_ROOT를 읽지 않는다. 바깥 환경변수가 아무 폴더의 스캐너를 본체에서 돌리게 두지 않는다(Claude 검수 CA4).
// - 스캔은 PowerShell 예약 작업 조회와 폴더 크기 재기로 몇 초 걸린다. 본체를 멈추지 않게 worker 스레드에서 돌린다.
// - 폴더 열기의 허용 목록(allowedPaths)은 본체에만 둔다. 화면에는 스냅숏만 가고, 화면은 자산 id만 보낸다. 목록에 없는 id와 경로는 열지 않는다.
//   허용 목록에 들지 못한 자산은 스냅숏에서도 canOpenFolder를 끈다. 계기판에 눌러도 안 열리는 단추가 서지 않는다(GPT 검수 GA6).
// - 스냅숏을 화면에 넘기기 전에 주소 칸의 계정 · 비밀번호(userinfo), 비밀이 든 쿼리, 프래그먼트를 걷어 낸다. Git 원격 주소에 토큰이 박힌
//   작업본이 있어도 화면으로 새지 않는다(GPT 검수 GA1).
// - 스캔이 도는 동안 viewers.json에서 빠진 계정은 그 스캔의 답을 받지 못한다(GPT 검수 GA2).
// - 파일을 가리키는 id는 그 파일을 실행하지 않고 탐색기에서 그 파일을 고른 채 연다.
// 시험: desktop/tests/workflow-board.test.cjs.
const fs = require('node:fs');
const path = require('node:path');
const { defaultViewersFile } = require('./sns-health.cjs');
const { ID } = require('./site-visits.cjs');

const BOARD_DIR = Object.freeze(['tools', 'workflow-board']);
const SCANNER = 'scanner.js';
/* 계기판 화면이 쓰는 파일. 하나라도 없으면 이 PC에서는 계기판을 열지 않는다 */
const UI_FILES = Object.freeze(['index.html', 'style.css', 'board-app.mjs', 'solio-adapter.mjs']);
/* 자산 id의 길이 한도. 허깅페이스 · LoRA 자산 id는 Windows 모델 경로 조각으로 만들어져 200자를 넘기도 한다(238자 경로에서 223자 id).
   계기판 preload(workflow-board-preload.cjs)도 같은 수로 자른다 */
const ID_MAX = 512;
const SCAN_TIMEOUT_MS = 120000;
/* 주소를 담는 칸. 이 칸은 userinfo에 더해 비밀이 든 쿼리와 프래그먼트까지 걷는다. 다른 글 칸은 그 안의 userinfo만 걷는다 */
const URL_FIELDS = new Set(['sourceUrl', 'repoUrl', 'url', 'homepage', 'sourceDisplay', 'sourceRepo', 'href', 'link']);
const SECRET_PARAM = /token|key|secret|auth|pass(word|wd)?|pwd|sig(nature)?|credential|session|cookie|bearer|private/i;
/* scheme://(또는 //)와 첫 / ? # 사이에서 마지막 @까지(계정, 비밀번호, 토큰) */
const USERINFO = /((?:[a-z][a-z0-9+.-]*:)?\/\/)[^\s/?#]*@/gi;
const GITHUB_PREFIX = /^https?:\/\/github\.com\//i;
const SNAPSHOT_DEPTH = 12;

const isPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const boardFile = (root, name) => path.join(root, ...BOARD_DIR, name);
const accountId = account => (isPlain(account) && typeof account.synk_user_id === 'string' && ID.test(account.synk_user_id) ? account.synk_user_id : null);

/** 글 안의 주소에서 계정 · 비밀번호 · 토큰(userinfo)을 걷어 낸다 */
const stripUserinfo = text => (typeof text === 'string' ? text.replace(USERINFO, '$1') : text);

/** 주소 칸 하나: userinfo, 비밀이 든 쿼리(token · key · secret · auth · password 따위), 프래그먼트를 걷어 낸다. 주소 꼴이 아닌 글(owner/repo)도 같은 규칙이다 */
function cleanUrl(value) {
  if (typeof value !== 'string') return value;
  let text = stripUserinfo(value);
  const hash = text.indexOf('#');
  if (hash >= 0) text = text.slice(0, hash);
  const q = text.indexOf('?');
  if (q < 0) return text;
  const params = new URLSearchParams(text.slice(q + 1));
  const secret = [...new Set(params.keys())].filter(name => SECRET_PARAM.test(name));
  if (!secret.length) return text;
  for (const name of secret) params.delete(name);
  const rest = params.toString();
  return text.slice(0, q) + (rest ? `?${rest}` : '');
}

/**
 * 화면에 넘길 스냅숏. 원본은 그대로 두고 새로 만든다.
 * - 주소 칸은 cleanUrl, 다른 글은 userinfo만 걷는다. sourceDisplay가 sourceUrl에서 나온 글이면 걷은 sourceUrl에서 다시 만든다
 * - canOpenFolder는 그 id가 본체의 허용 목록에 있을 때만 켠다
 * - 너무 깊은 칸(SNAPSHOT_DEPTH 아래)은 넘기지 않는다
 */
function sanitizeSnapshot(snapshot, allowed = new Map()) {
  const walk = (value, depth, key) => {
    if (typeof value === 'string') return URL_FIELDS.has(key) ? cleanUrl(value) : stripUserinfo(value);
    if (value === null || typeof value !== 'object') return value;
    if (depth > SNAPSHOT_DEPTH) return null;
    if (Array.isArray(value)) return value.map(item => walk(item, depth + 1, null));
    if (!isPlain(value) || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) return null;
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, depth + 1, k)]));
    if (typeof value.sourceUrl === 'string' && typeof value.sourceDisplay === 'string' && value.sourceDisplay === value.sourceUrl.replace(GITHUB_PREFIX, '')) {
      out.sourceDisplay = out.sourceUrl.replace(GITHUB_PREFIX, '');
    }
    if (out.canOpenFolder === true) out.canOpenFolder = typeof out.id === 'string' && allowed.has(out.id);
    return out;
  };
  return walk(snapshot, 0, null);
}

function hasScanner(root, exists = fs.existsSync) {
  try { return typeof root === 'string' && path.isAbsolute(root) && exists(boardFile(root, SCANNER)) === true; } catch { return false; }
}

/** 계기판이 든 저장소 작업본. 없으면 null(이 PC에서는 프로그램이 서지 않는다). 설치 앱(packaged)은 환경변수를 읽지 않는다 */
function defaultRepoRoot(env = process.env, here = path.resolve(__dirname, '../..'), exists = fs.existsSync, { packaged = false } = {}) {
  const given = !packaged && typeof env.SYNK_WORKFLOW_BOARD_ROOT === 'string' ? env.SYNK_WORKFLOW_BOARD_ROOT.trim() : '';
  if (given && path.isAbsolute(given)) return path.resolve(given);
  if (hasScanner(here, exists)) return here;
  const ops = typeof env.LOCALAPPDATA === 'string' && path.isAbsolute(env.LOCALAPPDATA) ? path.join(env.LOCALAPPDATA, 'synk', 'ops', 'SYNK-appsscript') : null;
  return ops && hasScanner(ops, exists) ? ops : null;
}

/* worker 안에서 도는 글. 스캐너를 그 자리에서 새로 불러 스캔하고, 허용 목록은 [id, 경로] 줄로 돌려준다 */
const WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
try {
  const { scanAll } = require(workerData.scanner);
  const { snapshot, allowedPaths } = scanAll({ repoRoot: workerData.repoRoot });
  parentPort.postMessage({ ok: true, snapshot, allowedPaths: allowedPaths instanceof Map ? [...allowedPaths] : [] });
} catch (error) {
  parentPort.postMessage({ ok: false, message: String((error && error.message) || error).slice(0, 300) });
}`;

/** 스캐너를 worker 스레드에서 한 번 돌린다. { snapshot, allowedPaths: Map } */
function scanInWorker({ repoRoot }, { Worker = require('node:worker_threads').Worker, timeoutMs = SCAN_TIMEOUT_MS, timers = globalThis } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false, timer = null, worker = null;
    const finish = (done, value) => {
      if (settled) return;
      settled = true;
      timers.clearTimeout(timer);
      try { void Promise.resolve(worker?.terminate()).catch(() => {}); } catch { /* 이미 끝났다 */ }
      done(value);
    };
    try {
      worker = new Worker(WORKER_SOURCE, { eval: true, workerData: { scanner: boardFile(repoRoot, SCANNER), repoRoot } });
    } catch (error) { reject(error); return; }
    timer = timers.setTimeout(() => finish(reject, Object.assign(new Error('SCAN_TIMEOUT'), { code: 'SCAN_TIMEOUT' })), timeoutMs);
    timer?.unref?.();
    worker.once('message', message => (message?.ok === true
      ? finish(resolve, { snapshot: message.snapshot, allowedPaths: new Map(Array.isArray(message.allowedPaths) ? message.allowedPaths : []) })
      : finish(reject, new Error(message?.message || 'SCAN_FAILED'))));
    worker.once('error', error => finish(reject, error));
    worker.once('exit', code => finish(reject, new Error(`SCAN_EXIT_${code}`)));
  });
}

function createWorkflowBoard({ viewersFile = defaultViewersFile(), packaged = false, repoRoot = defaultRepoRoot(process.env, undefined, undefined, { packaged }), openPath = null, showItemInFolder = null, scanAllFn = null, fsImpl = fs } = {}) {
  const root = typeof repoRoot === 'string' && path.isAbsolute(repoRoot) ? repoRoot : null;
  const scan = typeof scanAllFn === 'function' ? scanAllFn : options => scanInWorker(options);
  // owner는 지금 캐시를 가진 계정이다. 계정이 바뀌면 캐시와 허용 목록을 버린다. generation은 버릴 때마다 올라 늦게 끝난 스캔을 버린다
  let owner = null, lastSnapshot = null, generation = 0, inflight = null;
  const allowedPaths = new Map();

  /** 볼 수 있는 계정 번호 목록. 파일이 없거나 깨졌으면 null(아무에게도 보이지 않는다) */
  function viewers() {
    if (!viewersFile) return null;
    try {
      const v = JSON.parse(fsImpl.readFileSync(viewersFile, 'utf8'));
      const ids = Array.isArray(v?.synk_user_ids) ? v.synk_user_ids.filter(id => typeof id === 'string' && ID.test(id)) : [];
      return ids.length ? ids : null;
    } catch { return null; }
  }
  function isAllowed(account) {
    const id = accountId(account);
    if (!id) return false;
    const allowed = viewers();
    return !!allowed && allowed.includes(id);
  }
  const allowedId = id => isAllowed({ synk_user_id: id });
  /** 이 PC에 스캐너와 화면 파일이 다 있는가 */
  function boardReady() {
    if (!root) return false;
    try { return [SCANNER, ...UI_FILES].every(name => fsImpl.statSync(boardFile(root, name)).isFile()); } catch { return false; }
  }
  function clear() {
    generation += 1;
    lastSnapshot = null;
    allowedPaths.clear();
    inflight = null;
  }
  function claim(account) {
    const id = accountId(account);
    if (owner !== id) { clear(); owner = id; }
    return id;
  }

  /**
   * 솔리오가 오브제를 세울지 묻는다. 무거운 스캔은 하지 않는다.
   * @returns { ok:true, available:false } — 볼 계정이 아님, 계정 없음, 이 PC에 계기판 파일이 없음
   *          { ok:true, available:true, ready:true, summary, scannedAt } — 지난 스캔이 없으면 summary · scannedAt은 null
   */
  function status(account) {
    if (!isAllowed(account) || !boardReady()) return { ok: true, available: false };
    const mine = owner === accountId(account) ? lastSnapshot : null;
    return { ok: true, available: true, ready: true, summary: mine?.summary || null, scannedAt: mine?.scannedAt || mine?.generatedAt || null };
  }

  /* 스캔 도중 볼 계정 목록에서 빠졌다. 그 계정의 캐시와 허용 목록을 버린다(GPT 검수 GA2) */
  function revoked() {
    clear();
    owner = null;
    return { ok: false, code: 'FORBIDDEN' };
  }

  /* 같은 계정의 스캔이 돌고 있으면 그 답을 같이 받는다. 스캔이 끝나면 viewers.json을 다시 읽어 그 사이 빠진 계정에는 답을 주지 않는다 */
  function runScan(who) {
    if (inflight && inflight.who === who && inflight.generation === generation) return inflight.promise;
    const epoch = generation;
    const promise = Promise.resolve()
      .then(() => scan({ repoRoot: root }))
      .then(result => {
        if (epoch !== generation || owner !== who) return { ok: false, code: 'AUTH_CHANGED' };
        if (!allowedId(who)) return revoked();
        if (!isPlain(result?.snapshot)) return { ok: false, code: 'SCAN_FAILED' };
        const paths = new Map();
        const given = result.allowedPaths instanceof Map ? result.allowedPaths : new Map();
        for (const [id, target] of given) {
          if (typeof id === 'string' && id && id.length <= ID_MAX && typeof target === 'string' && path.isAbsolute(target)) paths.set(id, target);
        }
        const snapshot = sanitizeSnapshot(result.snapshot, paths);
        if (!isPlain(snapshot)) return { ok: false, code: 'SCAN_FAILED' };
        allowedPaths.clear();
        for (const [id, target] of paths) allowedPaths.set(id, target);
        lastSnapshot = snapshot;
        return { ok: true, snapshot };
      }, error => {
        if (epoch !== generation) return { ok: false, code: 'AUTH_CHANGED' };
        if (owner === who && !allowedId(who)) return revoked();
        return { ok: false, code: error?.code === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED' };
      })
      .finally(() => { if (inflight?.promise === promise) inflight = null; });
    inflight = { who, generation: epoch, promise };
    return promise;
  }

  /** 계기판의 스냅숏. 지난 스캔이 있으면 그것을, 없으면 새로 스캔한다. { ok:true, snapshot } 또는 { ok:false, code } */
  async function getSnapshot(account) {
    if (!isAllowed(account)) return { ok: false, code: 'FORBIDDEN' };
    if (!boardReady()) return { ok: false, code: 'NOT_AVAILABLE' };
    const who = claim(account);
    if (lastSnapshot) return { ok: true, snapshot: lastSnapshot };
    return runScan(who);
  }
  /** 「지금 다시 스캔」. 늘 새로 스캔한다(같은 계정의 스캔이 돌고 있으면 그 답을 받는다) */
  async function rescan(account) {
    if (!isAllowed(account)) return { ok: false, code: 'FORBIDDEN' };
    if (!boardReady()) return { ok: false, code: 'NOT_AVAILABLE' };
    return runScan(claim(account));
  }

  /** 스캔이 찾은 자산 폴더를 탐색기에서 연다. 지난 스캔의 허용 목록에 있는 id만 받는다 */
  async function openFolder(account, id) {
    if (!isAllowed(account)) return { ok: false, code: 'FORBIDDEN' };
    if (owner !== accountId(account) || typeof id !== 'string' || !id || id.length > ID_MAX || !allowedPaths.has(id)) return { ok: false, code: 'NOT_ALLOWED' };
    const target = allowedPaths.get(id);
    let stat;
    try { stat = fsImpl.statSync(target); } catch { return { ok: false, code: 'NOT_FOUND' }; }
    try {
      if (stat.isDirectory()) {
        if (typeof openPath !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
        const failed = await openPath(target);
        return failed ? { ok: false, code: 'OPEN_FAILED' } : { ok: true };
      }
      if (stat.isFile()) {
        // 파일은 실행하지 않는다. 탐색기에서 그 파일을 고른 채 열거나, 그 길이 없으면 든 폴더를 연다
        if (typeof showItemInFolder === 'function') { showItemInFolder(target); return { ok: true }; }
        if (typeof openPath !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
        const failed = await openPath(path.dirname(target));
        return failed ? { ok: false, code: 'OPEN_FAILED' } : { ok: true };
      }
      return { ok: false, code: 'NOT_FOUND' };
    } catch { return { ok: false, code: 'OPEN_FAILED' }; }
  }

  /** 로그아웃 · 계정 바뀜 · 앱 끝: 캐시와 허용 목록을 버린다. 돌고 있던 스캔의 답도 버린다 */
  function reset() {
    clear();
    owner = null;
  }

  return { status, getSnapshot, rescan, openFolder, reset, isAllowed, boardReady, repoRoot: root, viewersFile };
}

module.exports = { createWorkflowBoard, defaultRepoRoot, defaultViewersFile, scanInWorker, sanitizeSnapshot, cleanUrl, boardFile, BOARD_DIR, UI_FILES, SCANNER, ID_MAX, SCAN_TIMEOUT_MS };
