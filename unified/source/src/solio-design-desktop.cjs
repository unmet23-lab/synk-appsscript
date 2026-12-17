'use strict';
/*
 * 솔리오 디자인실 본체 호스트(설계 2.2 (5), 2026-12-08). Electron 본체 안에서만 돈다.
 * - 로그인한 동안 프로세스 수명의 로컬 소켓을 연다. Windows는 \\.\pipe\synk-solio-design-<hash16>,
 *   macOS · Linux는 /tmp/synk-design-<uid>/<hash16>.sock(폴더 0o700, 소켓 0o600, 남은 소켓은 살아 있는지 본 뒤 지운다).
 * - 로그아웃 · 계정 전환 · 앱 종료 때 소켓을 닫고 세대를 올린다. 진행 중 일은 다음 확인 시점에서 멈춘다.
 * - 외부 요청은 4시점(받은 직후, AI · 이미지 직전, 디스크 쓰기 직전, 답하기 직전)마다 토큰 미폐기 · wipe_epoch ·
 *   지금 로그인 synk_user_id · sessionGeneration을 다시 본다. 하나라도 어긋나면 AUTH_SESSION_MISMATCH.
 * - 읽기 도구는 회원당 분당 30회, 생성 · 수정은 회원 전체(화면 + 모든 외부 도구) 동시 1건 · 30분 10건 · 한국 날짜 하루 40건.
 * - 외부 요청의 includeImages는 회원이 디자인실에서 allowMcpImages를 켠 때만 따른다(기본 꺼짐).
 * - 렌더러에는 절대 경로를 보내지 않는다. 기록(mcp-log.jsonl)에는 본문 · 토큰 없이 도구 이름 · 결과 코드만 200줄까지 남긴다.
 */
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const writeGuard = require('./write-guard.cjs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {randomBytes, randomUUID, createHash, createHmac, createPrivateKey, createPublicKey, verify, timingSafeEqual} = require('node:crypto');
const C = require('./solio-design-common.cjs');
const H = require('./office-homepage-html.cjs');
const E = require('./solio-design-engine.cjs');
const Binder = require('./solio-design-binder.cjs');
const {createDesignLlm} = require('./solio-design-llm.cjs');
const {createDesignImages} = require('./solio-design-images.cjs');
const {createDesignBrand} = require('./solio-design-brand.cjs');
const {createDesignRefs, createSignalFetcher} = require('./solio-design-refs.cjs');
const {createDesignPack, PACK_MODULES, EXPORT_FORMATS: PACK_EXPORTS} = require('./solio-design-pack.cjs');
const {canonicalDesignBrief} = require('./solio-canon.cjs');

const READ_TOOLS = new Set(['get_design_context', 'list_recent_designs', 'check_design_slop']);
const WRITE_TOOLS = new Set(['generate_design', 'revise_design']);
const TOOLS = new Set([...READ_TOOLS, ...WRITE_TOOLS]);
const LIMITS = Object.freeze({readPerMinute: 30, genWindowMs: 30 * 60_000, genPerWindow: 10, genPerDay: 40, slopHtmlBytes: 200 * 1024, slopMarkupBytes: 120 * 1024, requestBytes: 1024 * 1024, logLines: 200, idleMs: 15_000});
const PROVIDERS = Object.freeze(['auto', 'claude', 'codex', 'byok']);
const GEN_PROVIDERS = Object.freeze(['auto', 'claude', 'codex', 'byok', 'byok:claude', 'byok:openai', 'byok:gemini']);
const MESSAGES = Object.freeze({
  AUTH_SESSION_MISMATCH: '솔리오 로그인 상태가 바뀌어 요청을 멈췄습니다. 솔리오에 로그인한 뒤 다시 시도해 주세요.',
  INVALID_OR_REVOKED_TOKEN: '연결이 해제되었거나 만료되었습니다. 솔리오 디자인실의 외부 도구 연결에서 다시 연결해 주세요.',
  RATE_LIMIT: '요청이 많아 잠시 쉬어 갑니다. 1분 뒤 다시 시도해 주세요.',
  BUSY: '다른 시안을 만드는 중입니다. 끝난 뒤 다시 시도해 주세요.',
  WINDOW_LIMIT: '30분 동안 만들 수 있는 시안 10건을 모두 썼습니다. 잠시 뒤 다시 시도해 주세요.',
  DAY_LIMIT: '오늘 만들 수 있는 시안 40건을 모두 썼습니다. 내일 다시 시도해 주세요.',
  TOO_LARGE: '요청이 너무 커서 처리하지 않았습니다.',
  INPUT_TOO_LARGE: 'HTML 입력 전체가 200KB를 넘어 점검하지 않았습니다. 200KB 이하로 줄여 다시 보내 주세요.',
  MARKUP_TOO_LARGE: '내장 이미지를 뺀 HTML 마크업이 120KB를 넘어 점검하지 않았습니다. 마크업을 줄여 다시 보내 주세요.',
  CANCELLED: '요청이 취소되었습니다.',
  STORAGE: '저장된 연결 기록을 읽지 못해 안전하게 멈췄습니다. 잠시 후 다시 시도해 주세요.',
  CORRUPT: '저장된 연결 기록이 손상되어 안전하게 멈췄습니다. 파일을 확인한 뒤 다시 시도해 주세요.',
  STORAGE_LIMIT: '디자인실 저장 공간(40MB)이 가득 차 저장하지 않았습니다. 지난 시안을 정리한 뒤 다시 시도해 주세요.',
  VALUE: '요청 값을 확인해 주세요.',
  NOT_FOUND: '해당 시안을 찾지 못했습니다.',
  NOT_CONNECTED: '연결되어 있지 않은 도구입니다. 먼저 연결한 뒤 다시 시도해 주세요.',
  HOST_OWNED_BY_OTHER: '다른 솔리오 회원이 이미 이 도구에 연결해 두고 있어 덮어쓰지 않았습니다. 먼저 기존 연결을 해제해 주세요.',
  SECRET_DETECTED: '비밀번호나 키처럼 보이는 글이 있어 보내지 않았습니다.',
  NO_AI: '연결된 AI가 없습니다. 솔리오에서 Claude나 Codex를 연결하거나 API 키를 등록해 주세요.',
  AI: 'AI가 시안을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.',
  AI_SCHEMA: 'AI 응답 형식이 올바르지 않아 시안을 완성하지 못했습니다. 과금이 발생했을 수 있으니 재시도 전에 확인해 주세요.',
  AI_FORMAT: 'AI 응답을 읽지 못해 시안을 완성하지 못했습니다. 과금이 발생했을 수 있으니 재시도 전에 확인해 주세요.',
  AI_HTML: 'AI가 만든 HTML이 유효하지 않아 저장하지 못했습니다.',
  BYOK_FAILED: 'API 키 호출에 실패했습니다. 과금과 정산 상태를 확인한 뒤 다시 시도해 주세요.',
  VERSION_CONFLICT: '다른 작업이 먼저 시안을 수정해 충돌이 발생했습니다. 최신 시안을 확인한 뒤 다시 시도해 주세요.',
  TIMEOUT: '시간 안에 응답하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  FAILED: '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
});
const BUSY_LEASE_MS = 60_000;
const AUTH_ERROR_CODES = new Set(['AUTH_SESSION_MISMATCH', 'INVALID_OR_REVOKED_TOKEN', 'AUTH_CHANGED', 'UNAUTHORIZED', 'SIGNED_OUT']);
const fail = (code, message) => Object.assign(new Error(code), {code, message: message || MESSAGES[code] || code});
const isBool = v => typeof v === 'boolean';
const pickKeys = (obj, keys) => C.plainObject(obj) && Object.keys(obj).every(k => keys.includes(k));
const pickBilling = r => (r && typeof r === 'object' ? {
  ...(Number.isSafeInteger(r.chargedMicros) && r.chargedMicros > 0 ? {chargedMicros: r.chargedMicros} : {}),
  ...(r.settlementPending === true ? {settlementPending: true} : {}),
  ...(r.meterOverrun === true ? {meterOverrun: true} : {}),
  ...(r.estimatedAtCeiling === true ? {estimatedAtCeiling: true} : {}),
  ...(typeof r.requestId === 'string' && r.requestId ? {requestId: r.requestId.slice(0, 128)} : {}),
} : {});
function isPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

function socketPathFor(userData, platform = process.platform, uid = null) {
  const tag = C.userDataTag(userData);
  if (platform === 'win32') return {path: `\\\\.\\pipe\\synk-solio-design-${tag}`, dir: null, tag};
  let id = uid;
  if (id === null) { try { id = os.userInfo().uid; } catch { id = 'user'; } }
  const dir = path.join('/tmp', `synk-design-${id}`);
  return {path: path.join(dir, `${tag}.sock`), dir, tag};
}

/* POSIX 소켓 폴더: 내 것인 0o700 일반 폴더만 쓴다(링크 · 남의 폴더 거부) */
async function prepareSocketDir(dir) {
  try { await fsp.mkdir(dir, {mode: 0o700}); } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  const st = await fsp.lstat(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw fail('SOCKET_DIR');
  if (typeof process.getuid === 'function' && st.uid !== process.getuid()) throw fail('SOCKET_DIR');
  await fsp.chmod(dir, 0o700);
}
/*
 * 남은 소켓 파일: 누가 듣고 있으면 그대로 두고(ALREADY_RUNNING), 죽은 소켓이면 지운다.
 * GC19: 리스너가 없다는 것이 확인된 ECONNREFUSED · ENOENT에서만, 같은 소켓 파일(lstat().isSocket() · 같은 ino)인지 다시 본 뒤 지운다.
 * 800ms 시간 초과나 판별할 수 없는 오류는 지우지 않고 SOCKET_BUSY로 멈춘다.
 */
async function clearStaleSocket(sockPath, {probeMs = 800} = {}) {
  let st;
  try { st = await fsp.lstat(sockPath); } catch (e) { if (e?.code === 'ENOENT') return; throw e; }
  if (!st.isSocket()) throw fail('SOCKET_DIR');
  const probe = await new Promise(resolve => {
    const s = net.createConnection(sockPath);
    const t = setTimeout(() => { s.destroy(); resolve('unknown'); }, probeMs);
    s.once('connect', () => { clearTimeout(t); s.destroy(); resolve('alive'); });
    s.once('error', e => { clearTimeout(t); resolve(['ECONNREFUSED', 'ENOENT'].includes(e?.code) ? 'dead' : 'unknown'); });
  });
  if (probe === 'alive') throw fail('ALREADY_RUNNING');
  if (probe !== 'dead') throw fail('SOCKET_BUSY');
  let again;
  try { again = await fsp.lstat(sockPath); } catch (e) { if (e?.code === 'ENOENT') return; throw e; }
  if (!again.isSocket() || again.ino !== st.ino || again.dev !== st.dev) throw fail('SOCKET_BUSY');
  await fsp.unlink(sockPath).catch(e => { if (e?.code !== 'ENOENT') throw e; });
}
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const tokenLookupOf = raw => C.sha256Hex('synk-design-lookup:' + String(raw)).slice(0, 32);
const serverMacKeyOf = raw => C.sha256Hex('synk-design-server-mac:' + String(raw));
function deriveTokenKeys(raw) {
  const token = String(raw);
  const tokenLookup = tokenLookupOf(token);
  const serverMacKey = serverMacKeyOf(token);
  const seed = createHash('sha256').update('synk-design-ed25519:' + token, 'utf8').digest();
  const privKey = createPrivateKey({key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8'});
  const pubDer = createPublicKey(privKey).export({format: 'der', type: 'spki'}).toString('base64');
  return {tokenLookup, serverMacKey, pubDer};
}
function parseEd25519PubKey(b64) {
  if (typeof b64 !== 'string' || b64.length < 40 || b64.length > 100 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null;
  try {
    const der = Buffer.from(b64, 'base64');
    if (der.length !== 44) return null;
    const key = createPublicKey({key: der, format: 'der', type: 'spki'});
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch { return null; }
}
function decodeSig64(b64) {
  if (typeof b64 !== 'string' || b64.length < 80 || b64.length > 100 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null;
  try {
    const buf = Buffer.from(b64, 'base64');
    return buf.length === 64 ? buf : null;
  } catch { return null; }
}
function canonicalJson(v) {
  if (v && typeof v === 'object' && typeof v.toJSON === 'function') v = v.toJSON();
  if (v === null || v === undefined || typeof v === 'function' || typeof v === 'symbol') return 'null';
  if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (typeof v === 'object') {
    const parts = [];
    for (const k of Object.keys(v).sort()) {
      let val = v[k];
      if (val && typeof val === 'object' && typeof val.toJSON === 'function') val = val.toJSON();
      if (val === undefined || typeof val === 'function' || typeof val === 'symbol') continue;
      parts.push(JSON.stringify(k) + ':' + canonicalJson(val));
    }
    return '{' + parts.join(',') + '}';
  }
  return 'null';
}
const hmacHex = (key, msg) => createHmac('sha256', String(key)).update(String(msg), 'utf8').digest('hex');
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^[0-9a-f]{64}$/.test(a) || !/^[0-9a-f]{64}$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function createDesktopSolioDesign({userData, getAuthState, getByokApp = () => null, subscriptions = null, saveFile = null, solioCanon = null, onChanged = () => {},
  homeDir, appDataDir, platform = process.platform, env = process.env, nodeExecutable, packaged = false, archiveDir, deps = {}} = {}) {
  if (!userData || typeof userData !== 'string') throw new TypeError('userData required');
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState required');
  const root = path.join(path.resolve(userData), 'SolioDesign');
  const now = deps.now || Date.now;
  const llm = deps.llm || createDesignLlm({subscriptions, getByokApp});
  const images = deps.images || createDesignImages({getByokApp});
  const engine = createDesignEngine();
  const brand = deps.brand || createDesignBrand({root, llm, userData, now});
  const refs = deps.refs || createDesignRefs({root, ...(archiveDir ? {archiveDir} : {}), fetchSignals: deps.fetchSignals !== undefined ? deps.fetchSignals : createSignalFetcher(), now});
  const pack = deps.pack || createDesignPack({root, llm, now});
  const readCanonBrief = deps.canonicalDesignBrief || canonicalDesignBrief;
  const envOpts = {...(homeDir !== undefined ? {homeDir} : {}), ...(appDataDir !== undefined ? {appDataDir} : {}), platform, env};
  const sharedBase = homeDir !== undefined && homeDir !== null ? path.resolve(homeDir)
    : appDataDir !== undefined && appDataDir !== null ? path.resolve(appDataDir)
    : path.resolve((platform === 'win32' ? env?.USERPROFILE : env?.HOME) || env?.HOME || env?.USERPROFILE || os.homedir());
  const sharedRoot = deps.sharedLimitsRoot ? path.resolve(deps.sharedLimitsRoot) : path.join(sharedBase, '.solio-design-shared');
  const sock = deps.socketPath ? {path: deps.socketPath, dir: path.dirname(deps.socketPath), tag: C.userDataTag(userData)} : socketPathFor(userData, platform);
  const tokensFile = path.join(root, 'tokens.json');
  const tokensLock = path.join(root, '.tokens.lock');
  const displacedFile = path.join(sharedRoot, 'displaced-tokens.json');
  const displacedLock = path.join(sharedRoot, '.displaced.lock');
  const ping = () => { try { onChanged(); } catch { /* ignore */ } };
  function wrapLlm(base) {
    return new Proxy(base, {
      get(target, prop, receiver) {
        if (prop === 'runJson') {
          return async function(opts = {}) {
            if (typeof opts?.isCurrent?.refresh === 'function') {
              const err = await opts.isCurrent.refresh();
              if (err) return {ok: false, code: err === 'CANCELLED' ? 'CANCELLED' : 'AUTH_CHANGED'};
            }
            if (typeof opts?.isCurrent === 'function' && !opts.isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
            const out = await target.runJson(opts);
            if (typeof opts?.isCurrent?.refresh === 'function') {
              const err = await opts.isCurrent.refresh();
              if (err) return {ok: false, code: err === 'CANCELLED' ? 'CANCELLED' : 'AUTH_CHANGED', ...(err === 'CANCELLED' ? pickBilling(out) : {})};
            }
            if (typeof opts?.isCurrent === 'function' && !opts.isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
            return out;
          };
        }
        const v = Reflect.get(target, prop, receiver);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
  }
  function wrapImages(base) {
    return base ? new Proxy(base, {
      get(target, prop, receiver) {
        if (prop === 'generate') {
          return async function(opts = {}) {
            if (typeof opts?.isCurrent?.refresh === 'function') {
              const err = await opts.isCurrent.refresh();
              if (err) throw fail('AUTH_CHANGED');
            }
            if (typeof opts?.isCurrent === 'function' && !opts.isCurrent()) throw fail('AUTH_CHANGED');
            const out = await target.generate(opts);
            if (typeof opts?.isCurrent?.refresh === 'function') {
              const err = await opts.isCurrent.refresh();
              if (err) throw Object.assign(fail(err === 'CANCELLED' ? 'CANCELLED' : 'AUTH_CHANGED'), err === 'CANCELLED' ? pickBilling(out?.images || out) : {});
            }
            if (typeof opts?.isCurrent === 'function' && !opts.isCurrent()) throw fail('AUTH_CHANGED');
            return out;
          };
        }
        const v = Reflect.get(target, prop, receiver);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    }) : base;
  }
  function createDesignEngine() { return E.createDesignEngine({root, llm: wrapLlm(llm), images: wrapImages(images), now}); }

  let alive = true;
  let localGen = 0;
  let server = null;
  let lifecycle = Promise.resolve();
  const serverInos = new WeakMap();
  let loginKey = null;
  const conns = new Set();
  // GC16: 회원별 실행 토큰. 계정이 바뀌어도 지우지 않고, 각 작업이 finally에서 자기 토큰일 때만 푼다
  const busy = new Map();
  const readHits = new Map();
  let tokensCache = {tokens: []};
  // GC11: 원장 세대. 쓰기마다 올리고, 읽기는 시작할 때 세대가 그대로일 때만 캐시를 바꾼다
  let tokensGen = 0;
  let loadSeq = 0, appliedSeq = 0;
  const metaCache = new Map();
  const hostChains = new Map();
  const lockedHosts = new Set();
  const abortedTokens = new Set();

  // ── 로그인 · 세션 ──
  const login = () => {
    const w = C.loginOf(getAuthState);
    if (!w) return null;
    if (loginKey === null) loginKey = `${w.id}:${w.generation}`;
    return {...w, local: localGen};
  };
  function readJsonFileSyncStrict(filePath) {
    try {
      const st = fs.lstatSync(filePath);
      if (st.isSymbolicLink() || !st.isFile()) return {ok: false};
      const parent = path.dirname(filePath);
      if (parent !== path.resolve(root)) {
        const pst = fs.lstatSync(parent);
        if (pst.isSymbolicLink() || !pst.isDirectory()) return {ok: false};
      }
      return {ok: true, value: JSON.parse(fs.readFileSync(filePath, 'utf8'))};
    } catch {
      return {ok: false};
    }
  }
  function readDisplacedSync() {
    try {
      const pSt = fs.lstatSync(sharedRoot);
      if (pSt.isSymbolicLink() || !pSt.isDirectory()) return {ok: false};
    } catch (e) {
      return e?.code === 'ENOENT' ? {ok: true, entries: {}} : {ok: false};
    }
    try {
      const st = fs.lstatSync(displacedFile);
      if (st.isSymbolicLink() || !st.isFile()) return {ok: false};
      const v = JSON.parse(fs.readFileSync(displacedFile, 'utf8'));
      return C.plainObject(v) && C.plainObject(v.entries) ? {ok: true, entries: v.entries} : {ok: false};
    } catch (e) {
      return e?.code === 'ENOENT' ? {ok: true, entries: {}} : {ok: false};
    }
  }
  const isTokenDisplaced = sha => {
    if (abortedTokens.has(sha)) return true;
    const d = readDisplacedSync();
    return !d.ok || Object.hasOwn(d.entries, sha);
  };
  async function readDisplacedDoc() {
    let v;
    try { v = await C.readJsonSafe(displacedFile, null, {strict: true, checkParentsUpTo: sharedRoot}); }
    catch (e) { if (e?.code === 'SYMLINK_FORBIDDEN') throw e; throw fail('STORAGE'); }
    if (v === null) return {};
    if (!C.plainObject(v) || !C.plainObject(v.entries)) throw fail('CORRUPT');
    return {...v.entries};
  }
  async function recordDisplacedToken(sha, {hostId = '', reason = 'displaced'} = {}) {
    if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return false;
    await C.ensureDirSafe(sharedRoot);
    return C.withFileLock(displacedLock, async () => {
      const entries = await readDisplacedDoc();
      const added = !Object.hasOwn(entries, sha);
      entries[sha] = {at: new Date(now()).toISOString(), host_id: String(hostId || ''), reason};
      await C.writeJson(displacedFile, {v: 1, entries}, sharedRoot);
      return added;
    }, {rootBoundary: sharedRoot});
  }
  async function unrecordDisplacedToken(sha) {
    if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return;
    await C.withFileLock(displacedLock, async () => {
      const entries = await readDisplacedDoc();
      if (!Object.hasOwn(entries, sha)) return;
      delete entries[sha];
      await C.writeJson(displacedFile, {v: 1, entries}, sharedRoot);
    }, {rootBoundary: sharedRoot});
  }
  // GC12 · GF1 · GF2 · GE1 · GA5: 매 확인마다 디스크의 meta.json · tokens.json · 공유 displaced-tokens.json을 읽어 확정 · 미폐기 토큰만 허용한다
  const tokenOk = (who, rec) => {
    if (!rec || rec.revoked_at || rec.status === 'staging' || rec.subject_hash !== who.subjectHash) return false;
    if (isTokenDisplaced(rec.token_sha256)) return false;
    const mRes = readJsonFileSyncStrict(path.join(memberDir(who), 'meta.json'));
    if (!mRes.ok || !C.plainObject(mRes.value) || !Number.isSafeInteger(mRes.value.wipe_epoch) || mRes.value.wipe_epoch < 0) {
      metaCache.delete(who.subjectHash);
      return false;
    }
    if (Number(rec.wipe_epoch) !== mRes.value.wipe_epoch) return false;
    const tRes = readJsonFileSyncStrict(tokensFile);
    if (!tRes.ok || !C.plainObject(tRes.value) || !Array.isArray(tRes.value.tokens) || !tRes.value.tokens.every(validToken)) return false;
    const live = tRes.value.tokens.find(t => t.token_id === rec.token_id && t.token_sha256 === rec.token_sha256 && !t.revoked_at && t.status !== 'staging');
    if (!live || live.subject_hash !== who.subjectHash || Number(live.wipe_epoch) !== mRes.value.wipe_epoch) return false;
    if (live.pending_revoke_by) {
      const rep = tRes.value.tokens.find(t => t.token_id === live.pending_revoke_by && !t.revoked_at && t.status !== 'staging');
      if (rep) return false;
    }
    return true;
  };
  /* GF1 · F1: 비동기 4시점 확인(디스크에서 loadTokens + readMeta 재읽기, 로그인 · 토큰 · wipe_epoch를 signal?.aborted보다 먼저 검증) */
  async function verifyFreshAuth(who, rec, signal = null) {
    if (!alive || who.local !== localGen || !C.sameLogin(getAuthState, who)) return 'AUTH_SESSION_MISMATCH';
    if (rec) {
      try {
        const [doc, meta] = await Promise.all([loadTokens(), readMeta(who)]);
        if (!alive || who.local !== localGen || !C.sameLogin(getAuthState, who)) return 'AUTH_SESSION_MISMATCH';
        const live = doc.tokens.find(t => t.token_id === rec.token_id && t.token_sha256 === rec.token_sha256 && !t.revoked_at && t.status !== 'staging');
        if (!live || live.subject_hash !== who.subjectHash || !meta || meta.persisted !== true || !Number.isSafeInteger(meta.wipe_epoch) || Number(live.wipe_epoch) !== meta.wipe_epoch) {
          return 'AUTH_SESSION_MISMATCH';
        }
        if (!tokenOk(who, live)) return 'AUTH_SESSION_MISMATCH';
      } catch {
        return 'AUTH_SESSION_MISMATCH';
      }
    }
    if (signal?.aborted) return 'CANCELLED';
    return null;
  }
  /* 동기 확인: 엔진 · 이미지 · 저장 직전에 부른다 */
  const guard = (who, rec = null, signal = null) => () => alive && who.local === localGen && C.sameLogin(getAuthState, who) && (!rec || tokenOk(who, rec)) && !signal?.aborted;

  // ── 파일 ──
  const memberDir = who => C.memberRoot(root, who.subjectHash);
  const sharedMemberDir = who => C.memberRoot(sharedRoot, who.subjectHash);
  const validToken = t => C.plainObject(t)
    && typeof t.token_id === 'string' && t.token_id.length > 0 && t.token_id.length <= 128
    && typeof t.token_sha256 === 'string' && t.token_sha256.length > 0 && t.token_sha256.length <= 128
    && typeof t.host_id === 'string' && t.host_id.length > 0
    && typeof t.subject_hash === 'string' && t.subject_hash.length > 0
    && Number.isSafeInteger(t.wipe_epoch) && t.wipe_epoch >= 0
    && (t.created_at === undefined || typeof t.created_at === 'string')
    && (t.revoked_at === null || t.revoked_at === undefined || typeof t.revoked_at === 'string')
    && (t.token_lookup === undefined || (typeof t.token_lookup === 'string' && /^[0-9a-f]{24,32}$/.test(t.token_lookup)))
    && (t.server_mac_key === undefined || (typeof t.server_mac_key === 'string' && /^[0-9a-f]{64}$/.test(t.server_mac_key)))
    && (t.client_pubkey === undefined || parseEd25519PubKey(t.client_pubkey) !== null)
    && (t.status === undefined || t.status === 'active' || t.status === 'staging')
    && (t.pending_revoke_by === undefined || t.pending_revoke_by === null || (typeof t.pending_revoke_by === 'string' && t.pending_revoke_by.length > 0 && t.pending_revoke_by.length <= 128))
    && (t.displaces_sha256 === undefined || t.displaces_sha256 === null || (typeof t.displaces_sha256 === 'string' && /^[0-9a-f]{64}$/.test(t.displaces_sha256)))
    && (t.cleanup_pending === undefined || t.cleanup_pending === false || t.cleanup_pending === true || t.cleanup_pending === 'disconnect' || t.cleanup_pending === 'rollback');
  const needsReconcile = t => (!t.revoked_at && (t.status === 'staging' || t.pending_revoke_by)) || Boolean(t.cleanup_pending);
  /* GC9 · GD8: 있는 원장을 읽지 못하거나 깨진 행 · 잘못된 tokens 구조가 있으면 조용히 걸러 덮지 않고 거부한다(ENOENT만 빈 상태) */
  async function readTokensDoc() {
    let v;
    try { v = await C.readJsonSafe(tokensFile, null, {strict: true}); } catch { throw fail('STORAGE'); }
    if (typeof deps.tokensReadHook === 'function') await deps.tokensReadHook();
    if (v === null) return {tokens: []};
    if (!C.plainObject(v) || !Array.isArray(v.tokens) || !v.tokens.every(validToken)) throw fail('CORRUPT');
    return {tokens: v.tokens};
  }
  const boundTokenOf = b => (b?.exists && typeof b.entry?.env?.SYNK_DESIGN_TOKEN === 'string' && b.entry.env.SYNK_DESIGN_TOKEN ? b.entry.env.SYNK_DESIGN_TOKEN : null);
  /* GF1 · GF2 · GF4 · GF5 · GE1 · GE2 · GE3 · GE6: 크래시 · 복원/해제 실패로 남은 staging / pending_revoke_by / cleanup_pending을 호스트 잠금 안에서만 정리한다 */
  async function reconcileHostLocked(hostId) {
    if (!Binder.HOST_IDS.includes(hostId)) return;
    const pre = await readTokensDoc();
    if (!pre.tokens.some(t => t.host_id === hostId && needsReconcile(t))) return;
    let bound = await Binder.readBoundEntry(hostId, envOpts);
    if (bound.error) return;
    let boundRaw = boundTokenOf(bound);
    let boundHash = boundRaw ? C.sha256Hex(boundRaw) : null;
    // GF4: 공유 폐기 원장을 읽지 못하면 호스트 설정과 토큰 원장을 건드리지 않고 다음 복구로 미룬다
    let displacedDoc;
    try { displacedDoc = await readDisplacedDoc(); } catch { return; }
    const isAborted = sha => abortedTokens.has(sha) || Object.hasOwn(displacedDoc, sha);
    let forcedClearedHash = null;
    // GF5 · GE2: rollback · disconnect 정리 대기(또는 aborted staging)의 해시가 현재 호스트 설정과 일치할 때만 해당 설정을 제거한다
    if (boundHash && pre.tokens.some(t => t.host_id === hostId && t.token_sha256 === boundHash && ((t.revoked_at && Boolean(t.cleanup_pending)) || (!t.revoked_at && t.status === 'staging' && isAborted(t.token_sha256))))) {
      const targetHash = boundHash;
      const cleaned = await (deps.unbindHost || Binder.unbindHost)({
        hostId, envOpts,
        verify: entry => typeof entry?.env?.SYNK_DESIGN_TOKEN === 'string' && C.sha256Hex(entry.env.SYNK_DESIGN_TOKEN) === targetHash,
      }).catch(() => null);
      if (cleaned?.ok || cleaned?.written === true) {
        if (cleaned?.written === true) forcedClearedHash = targetHash;
        bound = await Binder.readBoundEntry(hostId, envOpts);
        if (!bound.error) {
          boundRaw = boundTokenOf(bound);
          boundHash = boundRaw ? C.sha256Hex(boundRaw) : null;
        } else if (cleaned?.written === true) {
          boundHash = null;
        } else {
          return;
        }
      }
    }
    // GF1: 강제 교체 중 크래시한 staging 토큰을 승격하기 전에 이전 토큰 해시의 공유 폐기를 먼저 확정한다
    for (const st of pre.tokens) {
      if (!st.revoked_at && st.host_id === hostId && st.status === 'staging' && boundHash && st.token_sha256 === boundHash && !isAborted(st.token_sha256) && st.displaces_sha256) {
        try { await recordDisplacedToken(st.displaces_sha256, {hostId, reason: 'displaced'}); } catch { return; }
      }
    }
    const needsWrite = pre.tokens.some(t => t.host_id === hostId && (
      (!t.revoked_at && (t.status === 'staging' || t.pending_revoke_by))
      || (Boolean(t.cleanup_pending) && (!boundHash || t.token_sha256 !== boundHash || t.token_sha256 === forcedClearedHash))
    ));
    if (!needsWrite) return;
    await updateTokens(doc => {
      const at = new Date(now()).toISOString();
      const staged = doc.tokens.filter(t => !t.revoked_at && t.host_id === hostId && t.status === 'staging');
      for (const st of staged) {
        if (boundHash && st.token_sha256 === boundHash && !isAborted(st.token_sha256)) {
          const displacedSha = st.displaces_sha256 || null;
          delete st.status;
          delete st.displaces_sha256;
          for (const old of doc.tokens) {
            if (!old.revoked_at && old.host_id === hostId && (old.subject_hash === st.subject_hash || old.pending_revoke_by === st.token_id || (displacedSha && old.token_sha256 === displacedSha)) && old.token_id !== st.token_id) {
              old.revoked_at = at;
              delete old.pending_revoke_by;
            }
          }
        } else {
          st.revoked_at = at;
          delete st.status;
          delete st.displaces_sha256;
          if (boundHash && st.token_sha256 === boundHash && st.token_sha256 !== forcedClearedHash) st.cleanup_pending = 'rollback';
          for (const old of doc.tokens) {
            if (old.pending_revoke_by === st.token_id) delete old.pending_revoke_by;
          }
        }
      }
      for (const t of doc.tokens) {
        if (!t.revoked_at && t.host_id === hostId && t.pending_revoke_by) {
          const rep = doc.tokens.find(x => x.token_id === t.pending_revoke_by);
          if (rep && !rep.revoked_at && rep.status !== 'staging') {
            t.revoked_at = at;
            delete t.pending_revoke_by;
          } else if (!rep || rep.revoked_at) {
            delete t.pending_revoke_by;
          }
        }
        if (t.host_id === hostId && t.cleanup_pending && (!boundHash || t.token_sha256 !== boundHash || t.token_sha256 === forcedClearedHash)) {
          delete t.cleanup_pending;
        }
      }
    }, () => true);
  }
  async function reconcileStagedTokens(doc) {
    const hosts = [...new Set(doc.tokens.filter(t => needsReconcile(t) && !lockedHosts.has(t.host_id)).map(t => t.host_id))];
    for (const hostId of hosts) {
      try { await withHostLock(hostId, () => reconcileHostLocked(hostId)); } catch { /* another process or transient error */ }
    }
  }
  async function loadTokens() {
    const gen = tokensGen, seq = ++loadSeq;
    const doc = await readTokensDoc();
    if (gen === tokensGen && seq > appliedSeq) { tokensCache = doc; appliedSeq = seq; }
    if (tokensCache.tokens.some(needsReconcile)) {
      await reconcileStagedTokens(tokensCache);
    }
    return tokensCache;
  }
  async function updateTokens(work, isCurrent = () => true) {
    await C.ensureDirSafe(root);
    return C.withFileLock(tokensLock, async () => {
      const doc = await readTokensDoc();
      const out = await work(doc);
      // GC10 · GE6: 살아 있는 토큰과 호스트 설정 정리가 끝나지 않은 폐기 토큰은 모두 남기고, 30일 · 60개 상한은 정리가 끝난 폐기 토큰에만 적용한다
      const kept = doc.tokens.filter(t => !t.revoked_at || Boolean(t.cleanup_pending));
      const retired = doc.tokens.filter(t => t.revoked_at && !t.cleanup_pending && now() - Date.parse(t.revoked_at) < 30 * 86400_000).slice(-60);
      doc.tokens = doc.tokens.filter(t => kept.includes(t) || retired.includes(t));
      // GC7: 원장 커밋 바로 앞에서 로그인을 다시 본다
      if (!isCurrent()) throw fail('AUTH_SESSION_MISMATCH');
      await C.writeJson(tokensFile, {v: 1, tokens: doc.tokens}, root);
      tokensGen++;
      tokensCache = doc;
      appliedSeq = ++loadSeq;
      return out;
    }, {rootBoundary: root});
  }
  const DEFAULT_META = () => ({v: 1, wipe_epoch: 0, allowMcpImages: false, preferredProvider: 'auto'});
  /* 회원 메타. 없으면 기본값(persisted:false), 있는데 깨졌으면 META_CORRUPT로 멈춘다(GC9 · GC12) */
  async function readMeta(who) {
    let v;
    try { v = await C.readJsonSafe(path.join(memberDir(who), 'meta.json'), null, {strict: true}); }
    catch { metaCache.delete(who.subjectHash); throw fail('META_CORRUPT'); }
    if (v !== null && (!C.plainObject(v) || !Number.isSafeInteger(v.wipe_epoch) || v.wipe_epoch < 0)) { metaCache.delete(who.subjectHash); throw fail('META_CORRUPT'); }
    const meta = v === null ? {...DEFAULT_META(), persisted: false}
      : {v: 1, wipe_epoch: v.wipe_epoch, allowMcpImages: v.allowMcpImages === true, preferredProvider: PROVIDERS.includes(v.preferredProvider) ? v.preferredProvider : 'auto', persisted: true};
    metaCache.set(who.subjectHash, meta);
    return meta;
  }
  async function writeMeta(who, patch, isCurrent) {
    const dir = memberDir(who);
    await C.ensureDirSafe(dir, root);
    return C.withFileLock(path.join(dir, '.meta.lock'), async () => {
      const {persisted, ...cur} = await readMeta(who);
      if (!persisted && patch.wipe_epoch === undefined) {
        // GD4: meta.json이 없을 때 이미 이 회원의 활성 토큰이 원장에 있으면 0으로 되돌리지 않고 maxExistingEpoch + 1로 올린다
        const doc = await readTokensDoc();
        const active = doc.tokens.filter(t => !t.revoked_at && t.subject_hash === who.subjectHash);
        if (active.length) {
          const maxEpoch = active.reduce((m, t) => Math.max(m, Number.isSafeInteger(t.wipe_epoch) && t.wipe_epoch >= 0 ? t.wipe_epoch : 0), 0);
          cur.wipe_epoch = maxEpoch + 1;
        }
      }
      const meta = {...cur, ...patch};
      if (!isCurrent()) throw fail('AUTH_SESSION_MISMATCH');
      await C.writeJson(path.join(dir, 'meta.json'), meta, root);
      const cached = {...meta, persisted: true};
      metaCache.set(who.subjectHash, cached);
      return cached;
    }, {rootBoundary: root});
  }
  /* GC12: 첫 토큰을 내기 전에 wipe_epoch를 디스크에 남긴다 */
  async function ensureMetaPersisted(who, isCurrent) {
    const meta = await readMeta(who);
    return meta.persisted ? meta : writeMeta(who, {}, isCurrent);
  }
  /* 생성 · 수정 횟수 및 동시 실행 잠금(GC9 · GF7 · GE5): 회원 공유 limits.json에 횟수와 실행 잠금을 원자적으로 예약 · 해제한다 */
  const sameLimitPath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const isLeaseAlive = cur => C.plainObject(cur)
    && typeof cur.token === 'string' && cur.token.length > 0
    && Number.isSafeInteger(cur.pid) && cur.pid > 0
    && Number.isFinite(cur.heartbeat) && Date.now() - cur.heartbeat < BUSY_LEASE_MS
    && isPidAlive(cur.pid);
  function mergeHits(a, b) {
    const ca = new Map(), cb = new Map();
    for (const x of a) ca.set(x, (ca.get(x) || 0) + 1);
    for (const x of b) cb.set(x, (cb.get(x) || 0) + 1);
    const out = [];
    for (const k of new Set([...ca.keys(), ...cb.keys()])) {
      const n = Math.max(ca.get(k) || 0, cb.get(k) || 0);
      for (let i = 0; i < n; i++) out.push(k);
    }
    return out.sort((x, y) => x - y);
  }
  async function readLimitsDoc(file, boundary) {
    let v;
    try { v = await C.readJsonSafe(file, null, {strict: true, checkParentsUpTo: boundary}); }
    catch (e) { if (e?.code === 'SYMLINK_FORBIDDEN') throw e; throw fail('STORAGE'); }
    if (v === null) return {gen: [], lease: null};
    if (!C.plainObject(v) || !Array.isArray(v.gen) || !v.gen.every(n => Number.isSafeInteger(n) && n > 0)) throw fail('CORRUPT');
    return {gen: [...v.gen], lease: isLeaseAlive(v.lease) ? v.lease : null};
  }
  async function readCombinedLimits(who) {
    const sFile = path.join(sharedMemberDir(who), 'limits.json');
    const lFile = path.join(memberDir(who), 'limits.json');
    const sDoc = await readLimitsDoc(sFile, sharedRoot);
    if (sameLimitPath(sFile, lFile)) return {hits: sDoc.gen, lease: sDoc.lease};
    const lDoc = await readLimitsDoc(lFile, root);
    return {hits: mergeHits(sDoc.gen, lDoc.gen), lease: sDoc.lease || lDoc.lease};
  }
  async function reserveGenSlot(who, runToken, isCurrent) {
    const sDir = sharedMemberDir(who);
    await C.ensureDirSafe(sDir, sharedRoot);
    return C.withFileLock(path.join(sDir, '.limits.lock'), async () => {
      const {hits: rawHits, lease} = await readCombinedLimits(who);
      if (lease) return 'BUSY';
      const t = now();
      const hits = rawHits.filter(x => t - x < 2 * 86400_000);
      if (hits.filter(x => t - x < LIMITS.genWindowMs).length >= LIMITS.genPerWindow) return 'WINDOW_LIMIT';
      if (hits.filter(x => C.kstDay(x) === C.kstDay(t)).length >= LIMITS.genPerDay) return 'DAY_LIMIT';
      if (typeof isCurrent?.refresh === 'function') {
        const err = await isCurrent.refresh();
        if (err) return err;
      }
      if (!isCurrent()) return 'AUTH_SESSION_MISMATCH';
      hits.push(t);
      await C.writeJson(path.join(sDir, 'limits.json'), {v: 1, gen: hits, lease: {token: runToken, pid: process.pid, heartbeat: Date.now()}}, sharedRoot);
      return null;
    }, {rootBoundary: sharedRoot});
  }
  async function touchGenLease(who, runToken) {
    const sDir = sharedMemberDir(who);
    try {
      await C.withFileLock(path.join(sDir, '.limits.lock'), async () => {
        const sFile = path.join(sDir, 'limits.json');
        const doc = await readLimitsDoc(sFile, sharedRoot);
        if (doc.lease?.token === runToken) await C.writeJson(sFile, {v: 1, gen: doc.gen, lease: {token: runToken, pid: process.pid, heartbeat: Date.now()}}, sharedRoot);
      }, {rootBoundary: sharedRoot, timeoutMs: 1000});
    } catch { /* best-effort */ }
  }
  async function releaseGenLease(who, runToken) {
    const sDir = sharedMemberDir(who);
    await C.withFileLock(path.join(sDir, '.limits.lock'), async () => {
      const sFile = path.join(sDir, 'limits.json');
      const doc = await readLimitsDoc(sFile, sharedRoot);
      if (doc.lease?.token === runToken) await C.writeJson(sFile, {v: 1, gen: doc.gen}, sharedRoot);
    }, {rootBoundary: sharedRoot, timeoutMs: 5000});
  }
  async function limitsView(who) {
    let state;
    try { state = await readCombinedLimits(who); }
    catch (e) {
      // GD11: limits.json을 읽지 못하면 가득 남은 것처럼 속이지 않고 불가 상태와 오류를 그대로 알린다
      return {windowLeft: null, dayLeft: null, remaining: null, busy: busy.has(who.subjectHash), limitsUnavailable: true, error: e?.code || 'STORAGE'};
    }
    const t = now();
    return {windowLeft: Math.max(0, LIMITS.genPerWindow - state.hits.filter(x => t - x < LIMITS.genWindowMs).length),
      dayLeft: Math.max(0, LIMITS.genPerDay - state.hits.filter(x => C.kstDay(x) === C.kstDay(t)).length), busy: busy.has(who.subjectHash) || Boolean(state.lease), limitsUnavailable: false};
  }
  /* GC17: 기록 파일은 회원 뿌리 아래 일반 파일만(상위 폴더 · 파일 링크 · 정션 거부) */
  async function logFileOf(who) {
    const dir = memberDir(who);
    const file = path.join(dir, 'mcp-log.jsonl');
    const rel = path.relative(path.resolve(root), file);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw fail('UNSAFE_PATH');
    await C.assertNotSymlink(file, {checkParentsUpTo: root});
    try { const st = await fsp.lstat(file); if (!st.isFile()) throw fail('UNSAFE_PATH'); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    return file;
  }
  async function logMcp(who, entry, isCurrent) {
    try {
      if (!isCurrent()) return;
      const dir = memberDir(who);
      await C.ensureDirSafe(dir, root);
      await C.withFileLock(path.join(dir, '.log.lock'), async () => {
        const file = await logFileOf(who);
        let lines = [];
        try { lines = (await fsp.readFile(file, 'utf8')).split('\n').filter(Boolean); }
        catch (e) { if (e?.code !== 'ENOENT') return; }
        // GC9: 깨진 줄이 있으면 덮어쓰지 않고 그대로 둔다
        for (const l of lines) { try { JSON.parse(l); } catch { return; } }
        lines.push(JSON.stringify({at: new Date(now()).toISOString(), host: entry.host, tool: entry.tool, format: entry.format || null, ok: entry.ok, code: entry.code || null, ms: entry.ms}));
        if (typeof isCurrent?.refresh === 'function' && (await isCurrent.refresh()) !== null) return;
        if (!isCurrent()) return;
        await logFileOf(who);
        await C.atomicWriteFile(file, lines.slice(-LIMITS.logLines).join('\n') + '\n', {mode: 0o600, rootBoundary: root});
      }, {rootBoundary: root});
    } catch { /* 기록 실패는 요청을 막지 않는다 */ }
  }
  async function readLog(who, n = 20) {
    try {
      const file = await logFileOf(who);
      const lines = (await fsp.readFile(file, 'utf8')).split('\n').filter(Boolean).slice(-n).reverse();
      return lines.map(l => { try { const x = JSON.parse(l); return {at: x.at, host: x.host, hostId: x.host, tool: x.tool, format: x.format || '', ok: !!x.ok, code: x.code || null, ms: Number.isFinite(Number(x.ms)) ? Math.round(Number(x.ms)) : null}; } catch { return null; } }).filter(Boolean);
    } catch { return []; }
  }

  // ── 공통 재료 ──
  const toReadError = e => (['AUTH_CHANGED', 'AUTH_SESSION_MISMATCH', 'CORRUPT', 'STORAGE', 'SYMLINK_FORBIDDEN', 'UNSAFE_PATH'].includes(e?.code) ? e : fail('STORAGE'));
  /* GD10: 정본 · 브랜드 · 참고가 정말 없을 때(ENOENT)만 비우고, 손상 · 읽기 오류는 삼키지 않고 올려보낸다 */
  async function canonOf(who, isCurrent = null) {
    try { return await readCanonBrief({userData, member: who.id, ...(isCurrent ? {current: isCurrent} : {})}); }
    catch (e) { if (e?.code === 'ENOENT') return null; throw toReadError(e); }
  }
  async function readBrandKit(who) {
    try { return await brand.activeKit(who); }
    catch (e) { if (e?.code === 'ENOENT') return null; throw toReadError(e); }
  }
  async function readSelectedRefs(who) {
    try { return await refs.selectedSignals(who); }
    catch (e) { if (e?.code === 'ENOENT') return []; throw toReadError(e); }
  }
  async function materials(who, {useCanon = true, useBrand = true, useRefs = true, isCurrent = null} = {}) {
    const [canonBrief, brandKit, refList] = await Promise.all([
      useCanon ? canonOf(who, isCurrent) : null,
      useBrand ? readBrandKit(who) : null,
      useRefs ? readSelectedRefs(who) : [],
    ]);
    return {canonBrief, brandKit, refs: refList};
  }
  /* 생성 · 수정: 회원 전체(공유 저장소 포함) 직렬 1건 + 횟수 한도 */
  async function withGenSlot(who, isCurrent, work) {
    if (busy.has(who.subjectHash)) return {ok: false, code: 'BUSY'};
    const runToken = randomUUID();
    busy.set(who.subjectHash, runToken);
    ping();
    let leaseHeld = false;
    let hb = null;
    try {
      const blocked = await reserveGenSlot(who, runToken, isCurrent);
      if (blocked) return {ok: false, code: blocked};
      leaseHeld = true;
      hb = setInterval(() => { void touchGenLease(who, runToken); }, 5000);
      hb.unref?.();
      return await work();
    } finally {
      if (hb) clearInterval(hb);
      if (leaseHeld) await releaseGenLease(who, runToken).catch(() => {});
      if (busy.get(who.subjectHash) === runToken) busy.delete(who.subjectHash);
      ping();
    }
  }
  const runtime = (preferred = 'auto') => { try { return llm.describe({preferred}); } catch { return {mode: 'none', cliProviders: [], byokProviders: [], imageProviders: [], notice: ''}; } };

  async function generateFor(who, isCurrent, {format, brief, useCanon = true, useBrand = true, useRefs = true, slopCheck = true, includeImages = false, provider = null, count = 2, origin = 'ui', allowImages = null}) {
    const meta = await readMeta(who);
    const mats = await materials(who, {useCanon, useBrand, useRefs, isCurrent});
    if (typeof isCurrent?.refresh === 'function') {
      const err = await isCurrent.refresh();
      if (err) return {ok: false, code: err};
    }
    if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
    const preferred = provider || meta.preferredProvider;
    return withGenSlot(who, isCurrent, async () => {
      if (typeof isCurrent?.refresh === 'function') {
        const err = await isCurrent.refresh();
        if (err) return {ok: false, code: err};
      }
      return engine.generate(who, {format, brief, ...mats, slopCheck, includeImages, preferred, count, isCurrent,
        imageProviders: runtime(preferred).imageProviders || [], origin, scope: {useCanon, useBrand}, ...(allowImages ? {allowImages} : {})});
    });
  }
  /* GC13 · GD9: 고칠 때도 처음 고른 정본 · 브랜드 범위를 쓰고, 대상 시안이 없으면 한도 슬롯을 쓰기 전에 NOT_FOUND */
  async function reviseFor(who, isCurrent, {revisionId, instruction, slopCheck = true, provider = null}) {
    const text = C.cleanMulti(instruction, 2000);
    if (!text) return {ok: false, code: 'VALUE'};
    if (C.hasSecret(text)) return {ok: false, code: 'SECRET_DETECTED'};
    const meta = await readMeta(who);
    const base = await engine.revision(who, revisionId);
    if (!base || base.pruned || !base.template) return {ok: false, code: 'NOT_FOUND'};
    const scope = {useCanon: base.scope?.useCanon !== false, useBrand: base.scope?.useBrand !== false};
    const mats = await materials(who, {...scope, useRefs: false, isCurrent});
    if (typeof isCurrent?.refresh === 'function') {
      const err = await isCurrent.refresh();
      if (err) return {ok: false, code: err};
    }
    if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
    return withGenSlot(who, isCurrent, async () => {
      if (typeof isCurrent?.refresh === 'function') {
        const err = await isCurrent.refresh();
        if (err) return {ok: false, code: err};
      }
      return engine.revise(who, {revisionId, instruction, slopCheck, preferred: provider || meta.preferredProvider, isCurrent, brandKit: mats.brandKit, canonBrief: mats.canonBrief});
    });
  }
  /* GC21: 전체 입력 200KB(INPUT_TOO_LARGE)와 이미지 뺀 마크업 120KB(MARKUP_TOO_LARGE)를 나눠 알린다 */
  function slopOf(html, format, mats) {
    if (Buffer.byteLength(html, 'utf8') > LIMITS.slopHtmlBytes) return {ok: false, code: 'INPUT_TOO_LARGE'};
    const stripped = H.stripEmbeddedImages(html, '');
    if (Buffer.byteLength(stripped, 'utf8') > LIMITS.slopMarkupBytes) return {ok: false, code: 'MARKUP_TOO_LARGE'};
    const res = E.auditDesignSlop(stripped, {format: E.FORMATS.includes(format) ? format : 'landing', brandKit: mats.brandKit, canon: mats.canonBrief});
    return {ok: true, score: res.score, issues: res.issues, recommendations: res.recommendations};
  }

  // ── 소켓 ──
  async function handleTool(who, rec, tool, args, isCurrent) {
    const a = C.plainObject(args) ? args : null;
    if (!a) return {ok: false, code: 'VALUE'};
    switch (tool) {
      case 'get_design_context': {
        if (Object.keys(a).length) return {ok: false, code: 'VALUE'};
        const mats = await materials(who, {isCurrent});
        const kit = mats.brandKit;
        // GC15: 글꼴은 fonts, 없으면 typography
        return {ok: true, result: {canon: mats.canonBrief, brandKit: kit ? {name: kit.name || null, palette: kit.palette, fonts: kit.fonts || kit.typography || null, voice: kit.voice || null, contrast: kit.contrast || null} : null,
          references: mats.refs, rules: E.RULES, formats: E.FORMATS}};
      }
      case 'list_recent_designs': {
        if (!pickKeys(a, ['limit']) || (a.limit !== undefined && !(Number.isSafeInteger(a.limit) && a.limit >= 1 && a.limit <= 20))) return {ok: false, code: 'VALUE'};
        const l = await engine.list(who, {limit: a.limit ?? 10});
        return {ok: true, result: {designs: l.runs.flatMap(r => r.drafts.map(d => ({designId: d.revisionId, runId: r.id, draftId: d.draftId, at: r.at, format: r.format, title: d.title, slopScore: d.slopScore, origin: r.origin}))).slice(0, a.limit ?? 10)}};
      }
      case 'check_design_slop': {
        if (!pickKeys(a, ['html', 'format']) || typeof a.html !== 'string' || (a.format !== undefined && !E.FORMATS.includes(a.format))) return {ok: false, code: 'VALUE'};
        if (Buffer.byteLength(a.html, 'utf8') > LIMITS.slopHtmlBytes) return {ok: false, code: 'INPUT_TOO_LARGE'};
        const mats = await materials(who, {useRefs: false, isCurrent});
        const res = slopOf(a.html, a.format, mats);
        return res.ok ? {ok: true, result: {score: res.score, issues: res.issues, recommendations: res.recommendations}} : res;
      }
      case 'generate_design': {
        const brief = a.brief === undefined ? '' : a.brief;
        if (!pickKeys(a, ['format', 'brief', 'count', 'includeImages', 'slopCheck', 'returnReact']) || !E.FORMATS.includes(a.format) || typeof brief !== 'string' || brief.length > 2000
          || (a.count !== undefined && ![1, 2].includes(a.count)) || [a.includeImages, a.slopCheck, a.returnReact].some(v => v !== undefined && !isBool(v))) return {ok: false, code: 'VALUE'};
        const meta = await readMeta(who);
        const wantImages = a.includeImages === true;
        // GC14 · GF1: 슬롯마다 보내기 직전에 최신 토큰 · 메타와 허용 설정을 다시 읽는다
        const allowImages = async () => {
          try {
            if (typeof isCurrent?.refresh === 'function' && (await isCurrent.refresh()) !== null) return false;
            return isCurrent() && (await readMeta(who)).allowMcpImages === true;
          } catch { return false; }
        };
        const res = await generateFor(who, isCurrent, {format: a.format, brief, slopCheck: a.slopCheck !== false, includeImages: wantImages && meta.allowMcpImages === true, count: a.count ?? 1,
          origin: `mcp:${rec.host_id}`, allowImages});
        if (!res.ok) return res;
        ping();
        const warn = wantImages && meta.allowMcpImages !== true ? ['솔리오 디자인실에서 외부 도구의 이미지 생성을 허용하지 않아 맞춤 SVG로 채웠습니다.'] : [];
        const shape = d => ({designId: d.revisionId, runId: res.runId, draftId: d.draftId, format: res.format, title: d.title, slopScore: d.slop?.score ?? null, slopBadge: d.slop?.badge || null,
          html: d.html, ...(a.returnReact ? {reactCode: E.convertHtmlToReactTsx(d.html)} : {}), sections: d.sections, images: d.images, warnings: [...warn, ...(d.warnings || [])], ...pickBilling(d)});
        const [first, ...rest] = res.drafts.map(shape);
        return {ok: true, result: {...first, alternatives: rest, ...pickBilling(res)}};
      }
      case 'revise_design': {
        if (!pickKeys(a, ['designId', 'instruction', 'returnReact']) || typeof a.designId !== 'string' || a.designId.length > 80 || typeof a.instruction !== 'string' || a.instruction.length > 2000
          || (a.returnReact !== undefined && !isBool(a.returnReact))) return {ok: false, code: 'VALUE'};
        const res = await reviseFor(who, isCurrent, {revisionId: a.designId, instruction: a.instruction});
        if (!res.ok) return res;
        ping();
        return {ok: true, result: {designId: res.revisionId, parentId: res.parent, title: res.title, slopScore: res.slop?.score ?? null, slopBadge: res.slop?.badge || null, html: res.html,
          ...(a.returnReact ? {reactCode: E.convertHtmlToReactTsx(res.html)} : {}), sections: res.sections, warnings: res.warnings, ...pickBilling(res)}};
      }
      default: return {ok: false, code: 'VALUE'};
    }
  }
  const takeRead = who => {
    const t = now();
    const hits = (readHits.get(who.subjectHash) || []).filter(x => t - x < 60_000);
    if (hits.length >= LIMITS.readPerMinute) { readHits.set(who.subjectHash, hits); return false; }
    hits.push(t);
    readHits.set(who.subjectHash, hits);
    return true;
  };
  const answer = out => {
    if (out?.ok === true) return {ok: true, result: out.result};
    const code = String(out?.code || 'FAILED').slice(0, 40);
    // GA6: 인증 · 권한 오류에는 이전 회원의 과금 · 정산 정보를 절대 붙이지 않는다
    return {ok: false, code, message: MESSAGES[code] || MESSAGES.FAILED, ...(AUTH_ERROR_CODES.has(code) ? {} : pickBilling(out))};
  };
  /*
   * 인증된 도구 호출 하나(4시점 확인). findRec(tokens)는 지금 원장에서 이 호출의 토큰 기록을 찾는다.
   * 돌려주는 값은 {ok, result} 또는 {ok:false, code, message, ...billing}
   */
  async function executeCall(findRec, tool, args, {signal = null} = {}) {
    const started = now();
    if (!TOOLS.has(tool)) return answer({code: 'VALUE'});
    // (1) 받은 직후
    const who = login();
    if (!who) return answer({code: 'AUTH_SESSION_MISMATCH'});
    try { await loadTokens(); await readMeta(who); } catch { return answer({code: 'AUTH_SESSION_MISMATCH'}); }
    const rec = findRec(tokensCache.tokens);
    // GE1 · GA5: 확정된(non-staging) 미폐기 · 미교체 토큰만 허용한다
    if (!rec || rec.status === 'staging' || isTokenDisplaced(rec.token_sha256)) return answer({code: 'INVALID_OR_REVOKED_TOKEN'});
    const isCurrent = guard(who, rec, signal);
    isCurrent.refresh = () => verifyFreshAuth(who, rec, signal);
    if (!isCurrent()) {
      const authOk = alive && who.local === localGen && C.sameLogin(getAuthState, who) && tokenOk(who, rec);
      return answer({code: authOk && signal?.aborted ? 'CANCELLED' : 'AUTH_SESSION_MISMATCH'});
    }
    if (READ_TOOLS.has(tool) && !takeRead(who)) return answer({code: 'RATE_LIMIT'});
    let out;
    try { out = await handleTool(who, rec, tool, args ?? {}, isCurrent); }
    catch (e) {
      const code = ['AUTH_CHANGED', 'AUTH_SESSION_MISMATCH'].includes(e?.code) ? 'AUTH_SESSION_MISMATCH'
        : ['CANCELLED', 'SECRET_DETECTED', 'STORAGE_LIMIT', 'STORAGE', 'CORRUPT', 'SYMLINK_FORBIDDEN', 'UNSAFE_PATH', 'LOCK_TIMEOUT'].includes(e?.code) ? e.code : 'FAILED';
      out = {ok: false, code, ...(AUTH_ERROR_CODES.has(code) ? {} : pickBilling(e))};
    }
    const committed = WRITE_TOOLS.has(tool) && out?.ok === true;
    const outBilling = pickBilling(out);
    if (out?.code === 'AUTH_CHANGED') {
      const authValid = alive && who.local === localGen && C.sameLogin(getAuthState, who) && tokenOk(who, rec);
      out = signal?.aborted && authValid ? {ok: false, code: 'CANCELLED', ...outBilling} : {ok: false, code: 'AUTH_SESSION_MISMATCH'};
    }
    if (signal?.aborted && !committed && !AUTH_ERROR_CODES.has(out?.code)) out = {ok: false, code: 'CANCELLED', ...outBilling};
    const logGuard = guard(who, rec);
    logGuard.refresh = () => verifyFreshAuth(who, rec);
    await logMcp(who, {host: rec.host_id, tool, format: typeof args?.format === 'string' && E.FORMATS.includes(args.format) ? args.format : null, ok: out?.ok === true, code: out?.ok ? null : String(out?.code || 'FAILED').slice(0, 40), ms: now() - started}, logGuard);
    // (4) 답하기 직전(GF1 · GE4 · GA6 · F1 · GF3): 취소 신호와 독립적으로 권한을 검증해 권한 오류는 과금 없이 차단하고, 유효 세션 취소는 과금 메타를 보존한다
    const authErr = await verifyFreshAuth(who, rec, null);
    if (authErr) return answer({code: authErr});
    if (signal?.aborted && !committed) out = {ok: false, code: 'CANCELLED', ...outBilling};
    return answer(out);
  }
  /* 본체 안(시험 · 진단)에서 원본 토큰으로 부르는 길. 소켓으로는 원본 토큰을 받지 않는다(GE1) */
  async function handleRequest(raw, {signal = null} = {}) {
    let req;
    try { req = JSON.parse(raw); } catch { return answer({code: 'VALUE'}); }
    if (!C.plainObject(req) || req.v !== 1 || typeof req.token !== 'string' || req.token.length > 200 || !TOOLS.has(req.tool)) return answer({code: 'VALUE'});
    const hash = C.sha256Hex(req.token);
    return executeCall(tokens => tokens.find(t => t.token_sha256 === hash && !t.revoked_at && t.status !== 'staging') || null, req.tool, req.args ?? {}, {signal});
  }
  /*
   * v2 소켓 대화(GE1 · GD1 · GD2 · GD6 · GF9 · GF10):
   *   hello(serverNonce) → auth(tokenLookup, clientNonce) → challenge(serverProof)
   *   → call(id, tool, args, Ed25519 sig) → result(id, result, serverProof).
   * - tokens.json에는 client_pubkey · server_mac_key만 두고 원본 토큰 · 비밀키는 절대 저장하지 않는다(GD1).
   * - 실행 중 서명된 {v:2, type:'cancel', id, sig}는 pending 체인을 기다리지 않고 즉시 검증해 AbortController를 끊는다(GD6).
   */
  function onConnection(socket) {
    conns.add(socket);
    const gen = localGen;
    const serverNonce = randomBytes(32).toString('hex');
    const ctrl = new AbortController();
    let stage = 'auth', size = 0, rec = null, pubKeyObj = null, clientNonce = null, tokenLookup = null, callId = null;
    let chunks = [], chunksLen = 0;
    const send = obj => { if (!socket.destroyed && stage !== 'done') socket.write(JSON.stringify(obj) + '\n'); };
    const finish = obj => { if (stage === 'done') return; stage = 'done'; if (!socket.destroyed) socket.end(JSON.stringify(obj) + '\n'); };
    const refuse = code => {
      const message = MESSAGES[code] || MESSAGES.FAILED;
      const payload = {v: 2, type: 'error', code, message};
      if (rec && clientNonce && rec.server_mac_key) {
        payload.serverProof = hmacHex(rec.server_mac_key, 'error:' + serverNonce + ':' + clientNonce + ':' + code + ':' + C.sha256Hex(message));
      }
      finish(payload);
    };
    function handleCancelLine(line) {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (!C.plainObject(msg) || msg.v !== 2 || msg.type !== 'cancel' || typeof msg.id !== 'string' || msg.id !== callId || !pubKeyObj || !clientNonce) return;
      const sigBuf = decodeSig64(msg.sig);
      if (!sigBuf) return;
      const payload = Buffer.from('cancel:' + serverNonce + ':' + clientNonce + ':' + msg.id, 'utf8');
      let ok = false;
      try { ok = verify(null, payload, pubKeyObj, sigBuf); } catch { ok = false; }
      if (ok) ctrl.abort();
    }
    function runActiveCall(tool, args) {
      const tokenId = rec.token_id;
      const tokenSha = rec.token_sha256;
      const clientPub = rec.client_pubkey;
      const macKey = rec.server_mac_key;
      const activeId = callId;
      void writeGuard.tick({member: login()?.id, product: 'design', compartment: 'company'}, async () => {
        let reply;
        try {
          reply = await executeCall(
            tokens => tokens.find(t => t.token_id === tokenId && t.token_sha256 === tokenSha && t.client_pubkey === clientPub && !t.revoked_at && t.status !== 'staging') || null,
            tool,
            args,
            {signal: ctrl.signal}
          );
        } catch { reply = answer({code: 'FAILED'}); }
        const final = gen === localGen && alive ? reply : answer({code: 'AUTH_SESSION_MISMATCH'});
        const serverProof = hmacHex(macKey, 'result:' + serverNonce + ':' + clientNonce + ':' + activeId + ':' + C.sha256Hex(canonicalJson(final)));
        finish({v: 2, type: 'result', id: activeId, result: final, serverProof});
      });
    }
    socket.setTimeout?.(LIMITS.idleMs, () => { if (stage !== 'running') socket.destroy(); });
    socket.on('close', () => { conns.delete(socket); ctrl.abort(); });
    socket.on('error', () => { /* 끊긴 연결 */ });
    send({v: 2, type: 'hello', serverNonce});
    async function onLine(line) {
      if (stage === 'done') return;
      if (stage === 'running') { handleCancelLine(line); return; }
      let msg;
      try { msg = JSON.parse(line); } catch { refuse('VALUE'); return; }
      if (!C.plainObject(msg) || msg.v !== 2) { refuse('VALUE'); return; }
      if (stage === 'auth') {
        if (msg.type !== 'auth' || typeof msg.tokenLookup !== 'string' || !/^[0-9a-f]{32}$/.test(msg.tokenLookup) || typeof msg.clientNonce !== 'string' || !/^[0-9a-f]{64}$/.test(msg.clientNonce)) { refuse('VALUE'); return; }
        stage = 'pending';
        const who = login();
        if (!who || gen !== localGen || !alive) { refuse('AUTH_SESSION_MISMATCH'); return; }
        try { await loadTokens(); await readMeta(who); } catch { refuse('AUTH_SESSION_MISMATCH'); return; }
        if (gen !== localGen || !alive || !C.sameLogin(getAuthState, who)) { refuse('AUTH_SESSION_MISMATCH'); return; }
        const found = tokensCache.tokens.find(t => !t.revoked_at && t.status !== 'staging' && t.token_lookup === msg.tokenLookup);
        if (!found || isTokenDisplaced(found.token_sha256)) { refuse('INVALID_OR_REVOKED_TOKEN'); return; }
        const pub = parseEd25519PubKey(found.client_pubkey);
        if (!pub || typeof found.server_mac_key !== 'string' || !/^[0-9a-f]{64}$/.test(found.server_mac_key)) { refuse('INVALID_OR_REVOKED_TOKEN'); return; }
        if (!tokenOk(who, found)) { refuse('AUTH_SESSION_MISMATCH'); return; }
        rec = found;
        pubKeyObj = pub;
        clientNonce = msg.clientNonce;
        tokenLookup = msg.tokenLookup;
        stage = 'call';
        send({v: 2, type: 'challenge', serverProof: hmacHex(rec.server_mac_key, 'server:' + serverNonce + ':' + clientNonce + ':' + tokenLookup)});
        return;
      }
      if (stage === 'call') {
        if (msg.type !== 'call' || typeof msg.id !== 'string' || !msg.id || msg.id.length > 100 || typeof msg.tool !== 'string' || !TOOLS.has(msg.tool)) { refuse('VALUE'); return; }
        const sigBuf = decodeSig64(msg.sig);
        if (!sigBuf) { refuse('INVALID_OR_REVOKED_TOKEN'); return; }
        const callArgs = msg.args ?? {};
        const sigPayload = Buffer.from('call:' + serverNonce + ':' + clientNonce + ':' + msg.id + ':' + msg.tool + ':' + C.sha256Hex(canonicalJson(callArgs)), 'utf8');
        let sigOk = false;
        try { sigOk = verify(null, sigPayload, pubKeyObj, sigBuf); } catch { sigOk = false; }
        if (!sigOk) { refuse('INVALID_OR_REVOKED_TOKEN'); return; }
        stage = 'running';
        callId = msg.id;
        socket.setTimeout?.(0);
        // GD6: executeCall을 pending 체인에서 await하지 않고 백그라운드로 돌려 cancel 줄이 막히지 않게 한다
        runActiveCall(msg.tool, callArgs);
      }
    }
    let pending = Promise.resolve();
    socket.on('data', rawChunk => {
      if (stage === 'done') return;
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk, 'utf8');
      size += chunk.length;
      if (size > LIMITS.requestBytes) { refuse('TOO_LARGE'); ctrl.abort(); return; }
      let offset = 0;
      while (stage !== 'done' && offset < chunk.length) {
        const nl = chunk.indexOf(0x0a, offset);
        if (nl < 0) {
          const tail = offset === 0 ? chunk : chunk.subarray(offset);
          chunks.push(tail);
          chunksLen += tail.length;
          break;
        }
        const part = chunk.subarray(offset, nl);
        let line;
        if (chunks.length) {
          if (part.length) chunks.push(part);
          line = Buffer.concat(chunks, chunksLen + part.length).toString('utf8');
          chunks = [];
          chunksLen = 0;
        } else {
          line = part.toString('utf8');
        }
        offset = nl + 1;
        // GD6: 실행 중 취소 줄은 pending 체인 뒤에 세우지 않고 즉시(out-of-band) 처리한다
        if (stage === 'running') { handleCancelLine(line); continue; }
        pending = pending.then(() => (stage === 'done' ? null : onLine(line))).catch(() => refuse('FAILED'));
      }
    });
  }
  const enqueueLifecycle = work => {
    const run = lifecycle.catch(() => {}).then(work);
    lifecycle = run.catch(() => {});
    return run;
  };
  async function openSocketInner() {
    if (!alive) return {ok: false, code: 'CLOSED'};
    if (server) return {ok: true};
    const startGen = localGen;
    const curAtStart = C.loginOf(getAuthState);
    if (loginKey === null && curAtStart) loginKey = `${curAtStart.id}:${curAtStart.generation}`;
    try {
      if (!login()) return {ok: false, code: 'SIGNED_OUT'};
      // GF2: 소켓을 열기 전에 크래시로 남은 staging / pending_revoke_by 쌍을 호스트 설정과 대조해 즉시 정리
      await loadTokens().catch(() => {});
      if (!alive || !login() || startGen !== localGen) return {ok: false, code: !alive ? 'CLOSED' : 'SIGNED_OUT'};
      if (platform !== 'win32') { await prepareSocketDir(sock.dir); await clearStaleSocket(sock.path); }
      const s = writeGuard.outside(() => (deps.createServer || net.createServer)(onConnection));
      await writeGuard.outside(() => new Promise((resolve, reject) => { s.once('error', reject); s.listen(sock.path, () => { s.off('error', reject); resolve(); }); }));
      s.on('error', () => { /* 듣기 중 오류는 다음 열기에서 다시 본다 */ });
      if (platform !== 'win32') { try { await fsp.chmod(sock.path, 0o600); serverInos.set(s, (await fsp.lstat(sock.path)).ino); } catch { /* ignore */ } }
      if (!alive || !login() || startGen !== localGen) { await closeServerInner(s); return {ok: false, code: !alive ? 'CLOSED' : 'SIGNED_OUT'}; }
      server = s;
      const cur = C.loginOf(getAuthState);
      if (loginKey === null && cur) loginKey = `${cur.id}:${cur.generation}`;
      return {ok: true};
    } catch (e) {
      return {ok: false, code: ['ALREADY_RUNNING', 'SOCKET_BUSY'].includes(e?.code) ? e.code : 'SOCKET'};
    }
  }
  async function closeServerInner(s = server) {
    if (!s) return;
    if (s === server) server = null;
    const ino = serverInos.get(s) ?? null;
    serverInos.delete(s);
    for (const c of conns) { try { c.destroy(); } catch { /* closed */ } }
    conns.clear();
    await new Promise(resolve => { try { s.close(() => resolve()); } catch { resolve(); } });
    if (platform !== 'win32' && ino !== null) {
      try { const st = fs.lstatSync(sock.path); if (st.isSocket() && st.ino === ino) fs.unlinkSync(sock.path); } catch { /* gone */ }
    }
  }
  const openSocket = () => enqueueLifecycle(() => openSocketInner());

  // ── 외부 도구 연결 ──
  const nodeAvailable = () => { try { return Binder.resolveNodeRunner({nodeExecutable, platform, env, packaged}) !== null; } catch { return false; } };
  async function mcpView(who) {
    // 읽기 전용 화면: 원장을 못 읽으면(GC9 · GD8) 덮어쓰지 않고 「연결 안 됨」으로 보이며 ledgerError를 알린다
    let ledgerError = false, ledgerErrorCode = null;
    try { await loadTokens(); } catch (e) { ledgerError = true; ledgerErrorCode = e?.code || 'STORAGE'; }
    const meta = await readMeta(who);
    const nodeOk = nodeAvailable();
    // GF6 · GA5: meta.json이 미영속이거나 공유 원장에서 밀려난 토큰은 연결 안 됨으로 정직하게 표시한다
    const inspectTokens = (ledgerError || !meta.persisted) ? [] : tokensCache.tokens.filter(t => t.status !== 'staging' && !isTokenDisplaced(t.token_sha256));
    const hosts = await Binder.inspectHostStatuses({tokens: inspectTokens, subjectHash: who.subjectHash, wipeEpoch: meta.wipe_epoch, nodeAvailable: nodeOk, socketPath: sock.path, envOpts});
    const rawLogs = await readLog(who, 50);
    const recentLogs = rawLogs.map(x => ({at: Date.parse(x.at) || 0, hostId: x.hostId, tool: x.tool, format: x.format || '', ok: x.ok, ms: x.ms, errorCode: x.code}));
    return {hosts: hosts.map(h => ({id: h.id, label: h.label, fileLabel: h.fileLabel, status: h.status, statusLabel: h.statusLabel, connected: h.status === 'connected'})),
      nodeAvailable: nodeOk, socket: server ? 'open' : 'closed', socketActive: !!server, allowMcpImages: meta.allowMcpImages, log: rawLogs.slice(0, 20), recentLogs,
      ...(ledgerError ? {ledgerError: true, ledgerErrorCode} : {})};
  }
  /* GC7: 호스트별 connect · rotate · disconnect를 설정 파일 변경부터 원장 커밋까지 한 락(프로세스 안 줄 + 파일 락)으로 직렬화한다 */
  function withHostLock(hostId, work) {
    const prev = hostChains.get(hostId) || Promise.resolve();
    const run = prev.catch(() => {}).then(async () => {
      await C.ensureDirSafe(root);
      return C.withFileLock(path.join(root, `.host-${hostId}.lock`), async () => {
        lockedHosts.add(hostId);
        try { return await work(); }
        finally { lockedHosts.delete(hostId); }
      }, {rootBoundary: root, timeoutMs: 15_000});
    });
    const tail = run.catch(() => {});
    hostChains.set(hostId, tail);
    tail.then(() => { if (hostChains.get(hostId) === tail) hostChains.delete(hostId); });
    return run;
  }
  /*
   * GD5 · GF2 · GF5 크래시 안전 연결 · 재발급:
   *   1) 새 토큰을 status:'staging'으로 등록하고 기존 활성 토큰에 pending_revoke_by를 표시한다(크래시 뒤 재시작 · 조회 시 설정과 대조해 즉시 정리).
   *   2) 호스트 설정에 새 토큰을 쓴다(실패하면 staging 토큰만 걷고 pending_revoke_by를 지운다).
   *   3) 설정 쓰기 성공 뒤에만 새 토큰을 확정하고 이전 활성 토큰을 폐기한다.
   *   - requireActive(mcpRotateToken): 이미 이 회원의 활성 토큰과 일치하는 호스트 바인딩이 있을 때만 재발급하고, 아니면 NOT_CONNECTED.
   * GC5: 이 본체가 실제로 듣고 있을 때만(외부 리스너 ALREADY_RUNNING은 실패) 설정을 쓴다.
   * GC8: 원장 저장이 실패하면 호스트 설정은 이전 항목(처음 연결이면 삭제)으로 되돌린다.
   */
  async function bindWithNewToken(who, hostId, isCurrent, {requireActive = false, force = false} = {}) {
    if (!Binder.HOST_IDS.includes(hostId)) return {ok: false, code: 'VALUE'};
    const opened = await openSocket();
    if (!(opened.ok && server)) return {ok: false, code: opened.code === 'ALREADY_RUNNING' ? 'ALREADY_RUNNING' : 'SOCKET'};
    return withHostLock(hostId, async () => {
      if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      let doc = await readTokensDoc();
      if (doc.tokens.some(t => t.host_id === hostId && needsReconcile(t))) {
        await reconcileHostLocked(hostId);
        doc = await readTokensDoc();
      }
      if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      const ownedTokenHashes = new Set(doc.tokens.filter(t => t.host_id === hostId && t.subject_hash === who.subjectHash).map(t => t.token_sha256));
      const boundCur = await Binder.readBoundEntry(hostId, envOpts);
      const boundRaw = boundTokenOf(boundCur);
      const boundCurHash = boundRaw ? C.sha256Hex(boundRaw) : null;
      if (requireActive) {
        const metaCur = await readMeta(who);
        if (!metaCur.persisted) return {ok: false, code: 'NOT_CONNECTED'};
        const activeMine = doc.tokens.filter(t => !t.revoked_at && t.status !== 'staging' && t.subject_hash === who.subjectHash && t.host_id === hostId && Number(t.wipe_epoch) === metaCur.wipe_epoch);
        if (!activeMine.length) return {ok: false, code: 'NOT_CONNECTED'};
        if (boundCur.error) return {ok: false, code: boundCur.error};
        if (!boundCurHash || !activeMine.some(t => t.token_sha256 === boundCurHash)) return {ok: false, code: 'NOT_CONNECTED'};
        if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      } else if (!force && !boundCur.error && boundCurHash && !ownedTokenHashes.has(boundCurHash)) {
        // GE3: 다른 회원 소유의 호스트 연결을 몰래 덮어쓰지 않고 거절한다
        return {ok: false, code: 'HOST_OWNED_BY_OTHER', message: MESSAGES.HOST_OWNED_BY_OTHER};
      }
      const meta = await ensureMetaPersisted(who, isCurrent);
      const raw = 'sdt_' + randomBytes(32).toString('base64url');
      const keys = deriveTokenKeys(raw);
      const rec = {
        token_id: randomUUID(),
        token_sha256: C.sha256Hex(raw),
        token_lookup: keys.tokenLookup,
        server_mac_key: keys.serverMacKey,
        client_pubkey: keys.pubDer,
        host_id: hostId,
        subject_hash: who.subjectHash,
        wipe_epoch: meta.wipe_epoch,
        created_at: new Date(now()).toISOString(),
        revoked_at: null,
        status: 'staging',
        ...(force && boundCurHash && !ownedTokenHashes.has(boundCurHash) ? {displaces_sha256: boundCurHash} : {}),
      };
      if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      try {
        await (deps.updateTokens || updateTokens)(d => {
          for (const t of d.tokens) {
            if (!t.revoked_at && t.host_id === hostId && (t.subject_hash === who.subjectHash || (force && boundCurHash && t.token_sha256 === boundCurHash))) {
              t.pending_revoke_by = rec.token_id;
            }
          }
          d.tokens.push(rec);
        }, isCurrent);
      } catch (e) {
        return {ok: false, code: e?.code === 'AUTH_SESSION_MISMATCH' ? 'AUTH_SESSION_MISMATCH' : e?.code === 'CORRUPT' ? 'CORRUPT' : 'STORAGE'};
      }
      const removeStaged = () => (deps.updateTokens || updateTokens)(d => {
        d.tokens = d.tokens.filter(t => t.token_id !== rec.token_id);
        for (const t of d.tokens) {
          if (t.pending_revoke_by === rec.token_id) delete t.pending_revoke_by;
        }
      }, () => true).catch(() => null);
      const markCleanupPending = async () => {
        abortedTokens.add(rec.token_sha256);
        await recordDisplacedToken(rec.token_sha256, {hostId, reason: 'rollback'}).catch(() => {});
        try {
          await (deps.updateTokens || updateTokens)(d => {
            const at = new Date(now()).toISOString();
            for (const t of d.tokens) {
              if (t.token_id === rec.token_id) {
                t.revoked_at = at;
                t.cleanup_pending = 'rollback';
                delete t.status;
                delete t.displaces_sha256;
              } else if (t.pending_revoke_by === rec.token_id) {
                delete t.pending_revoke_by;
              }
            }
          }, () => true);
        } catch (err) {
          throw fail(err?.code === 'CORRUPT' ? 'CORRUPT' : 'STORAGE');
        }
      };
      if (!isCurrent()) { await removeStaged(); return {ok: false, code: 'AUTH_SESSION_MISMATCH'}; }
      const bound = await (deps.bindHost || Binder.bindHost)({hostId, nodeExecutable, socketPath: sock.path, token: raw, packaged, envOpts, ...(force ? {allowTakeover: true} : {ownedTokenHashes})});
      const previous = bound?.previous ?? null;
      const rollback = () => (deps.restoreHostEntry || Binder.restoreHostEntry)({hostId, entry: previous, onlyIfToken: raw, envOpts}).catch(() => null);
      if (!bound?.ok) {
        if (bound?.written) {
          if (bound?.restored === true) {
            await removeStaged();
          } else {
            const rb = await rollback();
            if (rb?.ok) await removeStaged();
            else await markCleanupPending();
          }
        } else {
          await removeStaged();
        }
        return {ok: false, code: bound?.code || 'BIND_FAILED', message: bound?.message || null};
      }
      const prevRaw = typeof previous?.env?.SYNK_DESIGN_TOKEN === 'string' && previous.env.SYNK_DESIGN_TOKEN ? previous.env.SYNK_DESIGN_TOKEN : null;
      const displacedHash = prevRaw ? C.sha256Hex(prevRaw) : null;
      if (!isCurrent()) {
        const rb = await rollback();
        // GE2 · GA36: 호스트 설정 복원이 확인된 뒤에만 임시 기록을 지우고, 실패하면 비인증 복구 기록을 남기며 쓰기 실패를 삼키지 않는다
        if (rb?.ok) await removeStaged();
        else await markCleanupPending();
        return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      }
      let recordedDisplaced = false;
      try {
        // GA5 · GA37: 다른 회원/다른 userData의 토큰을 강제 교체하면 공유 displaced-tokens.json에 먼저 기록해 타 본체에서도 즉시 폐기한다
        if (displacedHash && displacedHash !== rec.token_sha256 && !ownedTokenHashes.has(displacedHash)) {
          recordedDisplaced = await recordDisplacedToken(displacedHash, {hostId, reason: 'displaced'});
        }
        await (deps.updateTokens || updateTokens)(d => {
          const at = new Date(now()).toISOString();
          for (const t of d.tokens) {
            if (t.token_id === rec.token_id) {
              delete t.status;
              delete t.displaces_sha256;
            } else if (!t.revoked_at && t.host_id === hostId && (t.subject_hash === who.subjectHash || (displacedHash && t.token_sha256 === displacedHash))) {
              t.revoked_at = at;
              delete t.pending_revoke_by;
            } else if (t.pending_revoke_by === rec.token_id) {
              delete t.pending_revoke_by;
            }
          }
        }, isCurrent);
      } catch (e) {
        const rb = await rollback();
        if (rb?.ok) {
          if (recordedDisplaced && displacedHash) await unrecordDisplacedToken(displacedHash).catch(() => {});
          await removeStaged();
        } else {
          // GF2: 복원이 실패한 모든 경로(STORAGE · CORRUPT · AUTH_SESSION_MISMATCH)에서 새 토큰을 비활성 정리 대기로 남겨 승격을 막는다
          await markCleanupPending();
        }
        return {ok: false, code: e?.code === 'AUTH_SESSION_MISMATCH' ? 'AUTH_SESSION_MISMATCH' : e?.code === 'CORRUPT' ? 'CORRUPT' : 'STORAGE'};
      }
      ping();
      return {ok: true, hostId, fileLabel: bound.fileLabel};
    });
  }
  /*
   * GC6 · GD3 · GF3 · GF4 · GE6: 세션을 확인하고, 호스트 락 안에서 이 회원의 토큰을 cleanup_pending으로 먼저 폐기한다.
   * 호스트 설정 제거가 확인될 때까지 소유권 해시와 cleanup_pending을 보존하고, 제거(또는 NOT_OWNER) 확인 뒤에만 해제한다.
   */
  async function disconnect(who, hostId, isCurrent) {
    if (!Binder.HOST_IDS.includes(hostId)) return {ok: false, code: 'VALUE'};
    return withHostLock(hostId, async () => {
      if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      await loadTokens();
      if (tokensCache.tokens.some(t => t.host_id === hostId && needsReconcile(t))) {
        await reconcileHostLocked(hostId);
      }
      if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      // 읽기 전용 사전 확인 + 이 회원 소유의 토큰 해시 수집
      await Binder.readBoundEntry(hostId, envOpts);
      if (!isCurrent()) return {ok: false, code: 'AUTH_SESSION_MISMATCH'};
      const ownedHashes = new Set();
      let hasActive = false, hasCleanup = false;
      for (const t of tokensCache.tokens) {
        if (t.subject_hash === who.subjectHash && t.host_id === hostId) {
          ownedHashes.add(t.token_sha256);
          if (!t.revoked_at) hasActive = true;
          if (t.cleanup_pending) hasCleanup = true;
        }
      }
      // GF3 · GE6: 호스트 설정 파일을 건드리기 전에 이 회원의 활성 토큰을 cleanup_pending 상태로 먼저 폐기한다
      let revokedCount = 0;
      if (hasActive) {
        revokedCount = await (deps.updateTokens || updateTokens)(doc => {
          const at = new Date(now()).toISOString();
          let n = 0;
          for (const t of doc.tokens) {
            if (t.subject_hash === who.subjectHash && t.host_id === hostId) {
              ownedHashes.add(t.token_sha256);
              if (!t.revoked_at) {
                t.revoked_at = at;
                t.cleanup_pending = 'disconnect';
                delete t.status;
                delete t.pending_revoke_by;
                n++;
              }
            }
          }
          return n;
        }, isCurrent);
        if (revokedCount > 0) ping();
      }
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      // GF4: verify 안에서 isCurrent()를 가장 먼저 확인해 세션 변경 시 설정 삭제를 거부한다
      const verify = entry => {
        if (!isCurrent()) throw fail('AUTH_CHANGED');
        const raw = entry?.env?.SYNK_DESIGN_TOKEN;
        if (typeof raw !== 'string' || !raw) return false;
        return ownedHashes.has(C.sha256Hex(raw));
      };
      const res = await (deps.unbindHost || Binder.unbindHost)({hostId, envOpts, verify});
      if ((res.ok || res.written === true || res.code === 'NOT_OWNER') && (revokedCount > 0 || hasCleanup)) {
        await (deps.updateTokens || updateTokens)(doc => {
          for (const t of doc.tokens) {
            if (t.subject_hash === who.subjectHash && t.host_id === hostId && t.cleanup_pending) delete t.cleanup_pending;
          }
        }, () => true).catch(() => null);
      }
      ping();
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      if (!res.ok) {
        if (res.code === 'AUTH_CHANGED') return {ok: false, code: 'AUTH_CHANGED'};
        return {ok: false, code: res.code, message: res.message || null, ...(revokedCount > 0 || res.code !== 'NOT_OWNER' ? {revoked: true} : {})};
      }
      return {ok: true, hostId};
    });
  }

  // ── 화면(IPC) ──
  async function asMember(work) {
    const who = login();
    if (!who) return {ok: false, code: 'SIGNED_OUT'};
    const isCurrent = guard(who);
    try {
      const out = await work(who, isCurrent);
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      return out;
    } catch (e) {
      const code = ['AUTH_CHANGED', 'AUTH_SESSION_MISMATCH'].includes(e?.code) ? 'AUTH_CHANGED'
        : ['SECRET_DETECTED', 'UNSAFE_PATH', 'SYMLINK_FORBIDDEN', 'STORAGE', 'STORAGE_LIMIT', 'CORRUPT', 'META_CORRUPT', 'LOCK_TIMEOUT', 'VALUE'].includes(e?.code) ? e.code : 'FAILED';
      return {ok: false, code};
    }
  }
  const mutated = res => { if (res?.ok) ping(); return res; };
  async function snapshot() {
    return asMember(async (who, isCurrent) => {
      const meta = await readMeta(who);
      let canonBrief = null, canonError = null;
      try { canonBrief = await canonOf(who, isCurrent); }
      catch (e) {
        if (['AUTH_CHANGED', 'AUTH_SESSION_MISMATCH'].includes(e?.code)) throw e;
        canonError = e?.code || 'STORAGE';
      }
      const list = await engine.list(who, {limit: 10});
      const activeRev = list.active?.revisionId ? await engine.revision(who, list.active.revisionId) : null;
      const chain = activeRev ? await engine.revisionChain(who, activeRev.id) : [];
      const activeRunMeta = list.runs.find(r => r.id === list.active?.runId) || list.runs[0] || null;
      let activeRun = null;
      if (activeRunMeta) {
        const drafts = (await Promise.all((activeRunMeta.drafts || []).map(async d => {
          const rev = d.revisionId ? await engine.revision(who, d.revisionId) : null;
          return {id: d.draftId, draftId: d.draftId, revisionId: d.revisionId, title: rev?.title || d.title || '', html: rev?.html || '',
            slop: rev?.slop || (d.slopScore != null ? {score: d.slopScore} : null), images: rev?.images || null, sections: rev?.sections || [], warnings: rev?.warnings || []};
        }))).filter(Boolean);
        activeRun = {id: activeRunMeta.id, at: activeRunMeta.at, format: activeRunMeta.format, selectedDraftId: list.active?.runId === activeRunMeta.id ? list.active.draftId : null, drafts};
      }
      const activeObj = activeRev ? {id: activeRev.id, runId: activeRev.runId, draftId: activeRev.draftId, revisionId: activeRev.id, format: activeRev.format, title: activeRev.title, html: activeRev.html,
        sections: activeRev.sections, slop: activeRev.slop, images: activeRev.images, warnings: activeRev.warnings, author: activeRev.author, history: chain} : null;
      const rt = runtime(meta.preferredProvider);
      const canonSummary = canonBrief ? {ready: canonBrief.canonReady, completeness: canonBrief.completeness, brandName: canonBrief.brandName, oneLiner: canonBrief.oneLiner, version: canonBrief.version} : null;
      const limits = await limitsView(who);
      const brandSnap = await brand.snapshot(who, {canonBrief});
      // 브랜드 팩 판이 손상되어도 다른 방은 열리게 팩 오류는 팩 칸에만 담는다
      let packView;
      try { packView = await pack.snapshot(who, {canonBrief, brandKit: brandSnap.kit}); }
      catch (e) {
        if (['AUTH_CHANGED', 'AUTH_SESSION_MISMATCH'].includes(e?.code)) throw e;
        packView = {ok: false, code: ['CORRUPT', 'SYMLINK_FORBIDDEN', 'UNSAFE_PATH'].includes(e?.code) ? e.code : 'STORAGE'};
      }
      return {ok: true, runtime: {...rt, available: rt.mode !== 'none', preferredProvider: meta.preferredProvider, nodeFound: nodeAvailable()},
        preference: {preferredProvider: meta.preferredProvider, allowMcpImages: meta.allowMcpImages},
        canon: canonSummary, canonSummary, ...(canonError ? {canonError} : {}),
        studio: {format: activeRun?.format || 'landing', runs: list.runs, active: activeObj, activeRun, activeRevision: activeObj, revisions: [...chain].reverse().map(x => ({...x, draftId: activeRev?.draftId || null})), running: limits.busy, progress: null, lastError: null},
        brand: brandSnap, refs: await refs.snapshot(who, {canonBrief}), pack: packView, mcp: await mcpView(who), limits, formats: E.FORMATS};
    });
  }
  const api = {
    snapshot,
    generate: (input = {}) => asMember(async (who, isCurrent) => {
      const {format, brief = '', useCanon = true, useBrand = true, useRefs = true, slopCheck = true, includeImages = false, provider = null} = input;
      if (!E.FORMATS.includes(format) || typeof brief !== 'string' || brief.length > 2000 || ![useCanon, useBrand, useRefs, slopCheck, includeImages].every(isBool)
        || (provider !== null && !GEN_PROVIDERS.includes(provider))) return {ok: false, code: 'VALUE'};
      return mutated(await generateFor(who, isCurrent, {format, brief, useCanon, useBrand, useRefs, slopCheck, includeImages, provider, count: 2, origin: 'ui'}));
    }),
    selectDraft: ({runId, draftId} = {}) => asMember(async (who, isCurrent) => mutated(await engine.selectDraft(who, {runId, draftId, isCurrent}))),
    revise: ({revisionId, instruction, slopCheck = true, provider = null} = {}) => asMember(async (who, isCurrent) => {
      if (typeof revisionId !== 'string' || typeof instruction !== 'string' || instruction.length > 2000 || !isBool(slopCheck) || (provider !== null && !GEN_PROVIDERS.includes(provider))) return {ok: false, code: 'VALUE'};
      return mutated(await reviseFor(who, isCurrent, {revisionId, instruction, slopCheck, provider}));
    }),
    revert: ({revisionId, targetRevisionId = null, expectedHead = null} = {}) => asMember(async (who, isCurrent) => {
      if ((revisionId !== undefined && revisionId !== null && typeof revisionId !== 'string')
        || (targetRevisionId !== null && typeof targetRevisionId !== 'string')
        || (expectedHead !== null && typeof expectedHead !== 'string')) return {ok: false, code: 'VALUE'};
      return mutated(await engine.revert(who, {revisionId, targetRevisionId, expectedHead, isCurrent}));
    }),
    exportHtml: ({revisionId} = {}) => asMember(async (who, isCurrent) => {
      const rev = await engine.revision(who, revisionId);
      if (!rev || rev.pruned || typeof rev.html !== 'string' || !rev.html.trim()) return {ok: false, code: 'NOT_FOUND'};
      const {saveText} = require('./office-feature-files.cjs');
      return saveText({saveFile, current: isCurrent}, {defaultName: `솔리오_시안_${rev.format}.html`, name: 'HTML', extensions: ['html'], text: rev.html});
    }),
    exportReact: ({revisionId, save = false} = {}) => asMember(async (who, isCurrent) => {
      if (!isBool(save)) return {ok: false, code: 'VALUE'};
      const rev = await engine.revision(who, revisionId);
      if (!rev || rev.pruned || typeof rev.html !== 'string' || !rev.html.trim()) return {ok: false, code: 'NOT_FOUND'};
      const code = E.convertHtmlToReactTsx(rev.html);
      if (!save) return {ok: true, code};
      const {saveText} = require('./office-feature-files.cjs');
      return saveText({saveFile, current: isCurrent}, {defaultName: 'SolioDesign.tsx', name: 'React TSX', extensions: ['tsx'], text: code});
    }),
    // GC18: 화면 점검도 MCP와 같은 회원별 분당 30회 읽기 한도를 쓴다
    checkSlop: ({html, format = 'landing'} = {}) => asMember(async (who, isCurrent) => {
      if (typeof html !== 'string' || !E.FORMATS.includes(format)) return {ok: false, code: 'VALUE'};
      if (!takeRead(who)) return {ok: false, code: 'RATE_LIMIT'};
      const res = slopOf(html, format, await materials(who, {useRefs: false, isCurrent}));
      return res.ok ? res : {...res, message: MESSAGES[res.code] || MESSAGES.FAILED};
    }),
    setPreference: (input = {}) => asMember(async (who, isCurrent) => {
      if (!pickKeys(input, ['preferredProvider', 'allowMcpImages'])) return {ok: false, code: 'VALUE'};
      const patch = {};
      if (input.preferredProvider !== undefined) { if (!PROVIDERS.includes(input.preferredProvider)) return {ok: false, code: 'VALUE'}; patch.preferredProvider = input.preferredProvider; }
      if (input.allowMcpImages !== undefined) { if (!isBool(input.allowMcpImages)) return {ok: false, code: 'VALUE'}; patch.allowMcpImages = input.allowMcpImages; }
      const meta = await writeMeta(who, patch, isCurrent);
      ping();
      return {ok: true, preference: {preferredProvider: meta.preferredProvider, allowMcpImages: meta.allowMcpImages}};
    }),
    brandGenerate: ({about = {}} = {}) => asMember(async (who, isCurrent) => {
      const meta = await readMeta(who);
      return mutated(await brand.generate(who, {about, canonBrief: await canonOf(who, isCurrent), isCurrent, preferred: meta.preferredProvider}));
    }),
    brandConfirm: ({readId, optionId, custom = null} = {}) => asMember(async (who, isCurrent) => mutated(await brand.confirm(who, {readId, optionId, custom, isCurrent}))),
    brandImportOffice: () => asMember(async (who, isCurrent) => mutated(await brand.importOffice(who, {isCurrent}))),
    refsSelect: ({ids} = {}) => asMember(async (who, isCurrent) => mutated(await refs.select(who, {ids, isCurrent}))),
    refsApplyPreset: ({packId} = {}) => asMember(async (who, isCurrent) => mutated(await refs.applyPreset(who, {packId, isCurrent}))),
    refsAutoPick: () => asMember(async (who, isCurrent) => mutated(await refs.autoPick(who, {canonBrief: await canonOf(who, isCurrent), isCurrent}))),
    refsAdd: ({url, label = ''} = {}) => asMember(async (who, isCurrent) => mutated(await refs.add(who, {url, label, isCurrent}))),
    refsRemove: ({id} = {}) => asMember(async (who, isCurrent) => mutated(await refs.remove(who, {id, isCurrent}))),
    packGenerate: ({module = 'all', useAi = false} = {}) => asMember(async (who, isCurrent) => {
      if (!(module === 'all' || PACK_MODULES.includes(module)) || !isBool(useAi)) return {ok: false, code: 'VALUE'};
      const meta = await readMeta(who);
      const canonBrief = await canonOf(who, isCurrent);
      const brandKit = await readBrandKit(who);
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      return mutated(await pack.generate(who, {module, useAi, canonBrief, brandKit, isCurrent, preferred: meta.preferredProvider}));
    }),
    packUpdate: ({module, patch = {}} = {}) => asMember(async (who, isCurrent) => {
      if (!PACK_MODULES.includes(module) || !C.plainObject(patch)) return {ok: false, code: 'VALUE'};
      const canonBrief = await canonOf(who, isCurrent);
      const brandKit = await readBrandKit(who);
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      return mutated(await pack.update(who, {module, patch, canonBrief, brandKit, isCurrent}));
    }),
    packExport: ({format} = {}) => asMember(async (who, isCurrent) => {
      if (!PACK_EXPORTS.includes(format)) return {ok: false, code: 'VALUE'};
      const canonBrief = await canonOf(who, isCurrent);
      const brandKit = await readBrandKit(who);
      return pack.exportArtifact(who, {format, canonBrief, brandKit, saveFile, isCurrent});
    }),
    mcpConnect: ({hostId, force = false} = {}) => asMember((who, isCurrent) => (!isBool(force) ? {ok: false, code: 'VALUE'} : bindWithNewToken(who, hostId, isCurrent, {requireActive: false, force}))),
    mcpRotateToken: ({hostId} = {}) => asMember((who, isCurrent) => bindWithNewToken(who, hostId, isCurrent, {requireActive: true})),
    mcpDisconnect: ({hostId} = {}) => asMember((who, isCurrent) => disconnect(who, hostId, isCurrent)),
    mcpSkillText: () => asMember(async () => ({ok: true, text: Binder.buildDesignSkillMarkdown()})),
    mcpSaveSkill: () => asMember(async (who, isCurrent) => {
      const {saveText} = require('./office-feature-files.cjs');
      return saveText({saveFile, current: isCurrent}, {defaultName: 'SKILL.md', name: 'Markdown', extensions: ['md'], text: Binder.buildDesignSkillMarkdown()});
    }),
    /*
     * 로그인 상태가 바뀌면 세대를 올리고 소켓을 닫았다가, 로그인 중이면 다시 연다.
     * GC16 · GC18: 실행 중 작업의 락(busy)과 읽기 한도(readHits)는 지우지 않는다(작업은 다음 확인 시점에 멈추고 스스로 락을 푼다, 한도는 1분 뒤 저절로 빠진다)
     */
    accountChanged() {
      const cur = C.loginOf(getAuthState);
      const key = cur ? `${cur.id}:${cur.generation}` : null;
      // GD7 · Carbon-E1: 같은 로그인 · 세대 재통지는 localGen을 올리지 않고 단일 lifecycle 체인 뒤에서 안전하게 재개한다
      if (alive && key && key === loginKey) {
        const reopen = openSocket();
        reopen.catch(() => {});
        return reopen;
      }
      loginKey = key;
      const stepGen = ++localGen;
      metaCache.clear();
      const reopen = enqueueLifecycle(async () => {
        await closeServerInner();
        if (!alive) return {ok: false, code: 'CLOSED'};
        if (stepGen !== localGen || !login()) return {ok: false, code: 'SIGNED_OUT'};
        return openSocketInner();
      });
      reopen.catch(() => {});
      ping();
      return reopen;
    },
    start: () => openSocket(),
    async close() {
      alive = false;
      localGen++;
      await enqueueLifecycle(() => closeServerInner());
    },
    socketPath: () => sock.path,
    handleRequest,
    // 시험 전용 들여다보기(렌더러 IPC로 노출하지 않는다)
    _test: {loadTokens, updateTokens, tokens: () => tokensCache.tokens, busy: () => new Map(busy), localGen: () => localGen},
  };
  return api;
}

module.exports = {createDesktopSolioDesign, socketPathFor, prepareSocketDir, clearStaleSocket, tokenLookupOf, deriveTokenKeys, canonicalJson, LIMITS, MESSAGES};
