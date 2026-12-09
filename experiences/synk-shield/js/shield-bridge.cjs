'use strict';
/*
 * SYNK Shield 메인 브리지(Electron 메인 신뢰 경계). 마스터 0단계 합류 틀이 준비되면 desktop/src/products/shield.manifest.cjs 한 줄로 연결한다.
 *
 * - 요청 IPC 정확히 10개(REQUEST_CHANNELS)와 알림 2개(ALERT_CHANNELS). 10개 모두 로그인 회원 전용 accountCall + 계정 열쇠 + 세대 번호를 거치고,
 *   인자는 채널별 닫힌 허용 목록(only)과 크기 상한으로 거른다. compartmentId는 렌더러 인자를 받지 않고 메인의 현재 칸을 쓴다.
 *   보조 채널(AUX_CHANNELS: Windows 보안 열기)은 10개 계약 밖의 OS 화면 열기 하나뿐이고 같은 accountCall을 거친다.
 * - 렌더러는 경로 문자열을 보내지 않는다. OS 대화 상자가 고른 경로는 1회용 불투명 pickId(5분)로만 오간다.
 * - IPC 9(격리 · 복원 · 영구 삭제)와 MCP 편집 · 승인 · DLP 설정 · 통째 삭제는 모두 호스트 확인 창을 거치고,
 *   확인 창 · 잠금 대기가 끝난 뒤 실제 변경 직전에 회원 · 칸 · 세대를 다시 검증한다(대기 중 계정 전환이면 AUTH_CHANGED).
 * - 네이티브 로더: Windows는 기본으로 .node · .sha256 무결성 검사가 필수다(누락 · 불일치 = 닫힌 실패 EGRESS_GUARD_DOWN).
 *   allowFallback: true를 명시한 개발 빌드만 JS 폴백을 쓴다. 해시 검증한 바이트 그대로를 본인 전용 새 폴더에 사본으로 두고 그 사본을 로드한다(검증과 로드 사이 교체 차단).
 *   macOS는 JS 폴백(shield-pii-fallback.mjs)을 쓰고 「기본 가림으로 동작 중」, 트레이 「보호 꺼짐」을 표시한다.
 *   실행 중 가림 엔진이 오류 · 시간 초과면 다른 엔진으로 바꿔 타지 않고 그 호출을 EGRESS_GUARD_DOWN으로 멈춘다.
 * - 격리 금고 통째 삭제(wipeMember · wipeCompartment)는 순수 JS로 quarantine.lock을 배타로 잡고 진행 중 격리 · 복원 표식이 사라진 뒤 지운다.
 *   판독 불가 표식은 진행 중으로 보고 기다리며, 시간이 다 되면 지우지 않고 멈춘다. 메모리(발견 목록 · 클립보드 대응표 · 폴더 감시)도 함께 정리한다.
 * - provides: piiEngine(mask · unmask · clear, 게이트웨이용 IPC 없이 메인 직접 호출), checkUrls(1단계 URL 기본 안전 규칙).
 */
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { withExclusiveLock } = require('./shield-updater.cjs');

const REQUEST_CHANNELS = Object.freeze([
  'synk:shield-snapshot',
  'synk:shield-scan-host',
  'synk:shield-scan-path',
  'synk:shield-scan-mcp',
  'synk:shield-approve-mcp-pin',
  'synk:shield-pii-mask',
  'synk:shield-pii-unmask',
  'synk:shield-pii-clear',
  'synk:shield-quarantine-act',
  'synk:shield-config-and-bundles',
]);
const ALERT_CHANNELS = Object.freeze(['synk:shield-progress', 'synk:shield-alert']);
/* 10개 요청 계약 밖의 보조 채널: OS 보안 화면 열기(데이터 변경 없음) */
const AUX_CHANNELS = Object.freeze(['synk:shield-open-windows-security']);
const WINDOWS_SECURITY_URL = 'windowsdefender://threat/';

const COPY = Object.freeze({
  integrity: '보안 엔진 무결성 확인에 실패해 보호와 외부 전송을 멈췄습니다. 솔리오를 다시 설치하거나 복구해 주세요.',
  fallback: '기본 가림으로 동작 중',
  trayOn: 'PC 보안 켜짐',
  trayOff: '보호 꺼짐',
  osShared: '이 PC의 모든 솔리오 계정에 공통 적용되는 AI 도구 설정입니다. 계속할까요?',
  rugPull: '이 AI 도구의 설명이 이전에 확인한 내용과 달라졌습니다. 실행하기 전에 변경된 내용을 확인해 주세요.',
  hardLink: '이 파일은 다른 자리에도 연결되어 있습니다. 격리 전 연결된 위치를 확인해 주세요.',
  authChanged: '로그인 계정이 바뀌어 검사를 멈추고 임시 기록을 지웠습니다.',
});

const PICK_TTL_MS = 5 * 60 * 1000;
const MAX_TEXT = 200 * 1024;
const PII_TIMEOUT_MS = 5000;
const SCAN_TIMEOUT_MS = 10 * 60 * 1000;
const HEX64 = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;

const err = (code, extra) => ({ ok: false, error: code, ...(extra || {}) });
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const sha256 = b => createHash('sha256').update(b).digest('hex');
const opaque = prefix => `${prefix}-${randomBytes(12).toString('hex')}`;
const coded = code => Object.assign(new Error(code), { code });

/* 채널별 닫힌 허용 목록 */
function only(args, spec) {
  const a = args === undefined ? {} : args;
  if (!isObj(a)) return null;
  for (const k of Object.keys(a)) if (!(k in spec)) return null;
  for (const [k, check] of Object.entries(spec)) if (a[k] !== undefined && !check(a[k])) return null;
  return a;
}
const oneOf = (...v) => x => v.includes(x);
const str = max => x => typeof x === 'string' && x.length <= max;
const idStr = x => typeof x === 'string' && ID.test(x);
/* 닫을 항목의 id: 발견 항목(f-…)과 호스트 점검 항목(브라우저 확장 id · host:종류:이름). 메모리의 목록과 정확히 같은지만 견주고 경로로 쓰지 않는다 */
const itemId = x => typeof x === 'string' && x.length >= 1 && x.length <= 600;
const bool = x => typeof x === 'boolean';
const textMax = x => typeof x === 'string' && Buffer.byteLength(x, 'utf8') <= MAX_TEXT;
const MAX_URLS = 500;
const MAX_WATCHED_DIRS = 8;
/* UNC(\\server\share · //server/share) · 장치 경로(\\?\ · \\.\)는 stat · watch 전에 거부한다(SMB 접속 · 자격 증명 노출 차단) */
const isRemotePath = p => typeof p !== 'string' || !p || /^[\\/]{2}/.test(p) || p.includes('\0');

/* 기본 경로: 주입이 없으면 Electron userData(있을 때) · %APPDATA% · %LOCALAPPDATA% */
function resolvePaths(p = {}) {
  let userData = p.userData;
  if (!userData) { try { userData = require('electron')?.app?.getPath?.('userData'); } catch { userData = null; } }
  if (!userData) userData = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'SYNK Solio');
  const localAppData = p.localAppData || process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return { userData, localAppData };
}

// ───────────── 네이티브 로더(pc-audit-native.cjs 패턴: asar.unpacked + fd SHA-256 핀 + 검증 바이트 사본 로드) ─────────────
function resolveUnpackedAsarPath(filePath) {
  const normalized = path.resolve(filePath);
  const token = `${path.sep}app.asar${path.sep}`;
  const idx = normalized.lastIndexOf(token);
  if (idx === -1) return normalized;
  const unpacked = path.join(normalized.slice(0, idx), 'app.asar.unpacked', normalized.slice(idx + token.length));
  let cur = path.join(normalized.slice(0, idx), 'app.asar.unpacked');
  for (const part of normalized.slice(idx + token.length).split(path.sep).filter(Boolean)) {
    const st = fs.lstatSync(cur);
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('Invalid shield native module path');
    cur = path.join(cur, part);
  }
  return unpacked;
}

/* 같은 해시의 검증 사본은 프로세스 안에서 한 번만 로드한다(같은 DLL을 여러 번 적재하지 않는다) */
const pinnedCopies = new Map();

function verifyAndLoadNative({ modulePath, shaPath, loader = require, fsImpl = fs, copyRoot = os.tmpdir() } = {}) {
  const resolved = resolveUnpackedAsarPath(modulePath);
  const expected = fsImpl.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0];
  if (!HEX64.test(expected)) throw new Error('Invalid shield native hash pin');
  const lst = fsImpl.lstatSync(resolved);
  if (!lst.isFile() || lst.isSymbolicLink()) throw new Error('Invalid shield native file type');
  const fd = fsImpl.openSync(resolved, 'r');
  let bytes;
  try {
    const st = fsImpl.fstatSync(fd, { bigint: true });
    if (!st.isFile()) throw new Error('Invalid shield native file type');
    bytes = fsImpl.readFileSync(fd);
    if (sha256(bytes) !== expected) throw new Error('Invalid shield native checksum');
    const pst = fsImpl.lstatSync(resolved, { bigint: true });
    if (!pst.isFile() || pst.isSymbolicLink() || pst.dev !== st.dev || pst.ino !== st.ino || pst.size !== st.size) throw new Error('Invalid shield native file identity');
  } finally {
    fsImpl.closeSync(fd);
  }
  const key = `${expected}|${loader === require ? 'require' : 'custom'}`;
  let addon = loader === require ? pinnedCopies.get(key) : null;
  if (!addon) {
    // 지난 실행이 남긴 오래된(1시간 넘은) 사본 폴더만 지운다. 막 만든 다른 프로세스의 사본은 건드리지 않고, 적재 중이면 잠겨 그대로 남는다
    try {
      for (const e of fs.readdirSync(copyRoot, { withFileTypes: true })) {
        if (!e.isDirectory() || !e.name.startsWith('synk-shield-native-')) continue;
        const p = path.join(copyRoot, e.name);
        try { if (Date.now() - fs.statSync(p).mtimeMs > 60 * 60 * 1000) fs.rmSync(p, { recursive: true }); } catch { /* 사용 중 */ }
      }
    } catch { /* 목록을 못 읽으면 건너뜀 */ }
    // 검증한 바이트 그대로를 본인 전용 새 폴더(mkdtemp)에 배타 생성으로 쓰고, 다시 해시를 맞춘 뒤 그 사본을 로드한다
    const dir = fs.mkdtempSync(path.join(copyRoot, 'synk-shield-native-'));
    const copy = path.join(dir, path.basename(resolved));
    fs.writeFileSync(copy, bytes, { flag: 'wx', mode: 0o600 });
    if (sha256(fs.readFileSync(copy)) !== expected) throw new Error('Invalid shield native copy');
    addon = loader(copy);
    if (loader === require) pinnedCopies.set(key, addon);
  }
  if (typeof addon?.run !== 'function' || typeof addon.runScanAsync !== 'function' || typeof addon.runPiiAsync !== 'function') throw new Error('Unavailable shield native exports');
  return addon;
}

/* 엔진 고르기. 돌려주는 것: { mode: 'native'|'fallback'|'down', addon?, fallback?, reason? }
 * Windows는 무결성 검사가 기본 필수. allowFallback: true(그리고 배포본이 아님)일 때만 개발 폴백을 허용한다. */
async function selectEngine({ platform = process.platform, packaged, allowFallback = false, env = process.env, modulePath, shaPath, loader, fsImpl, loadFallback } = {}) {
  const loadFb = async () => ({ mode: 'fallback', fallback: await (loadFallback ? loadFallback() : import('./shield-pii-fallback.mjs')) });
  if (platform === 'win32') {
    const devFallback = allowFallback === true && packaged !== true;
    const present = modulePath && fs.existsSync(modulePath) && shaPath && fs.existsSync(shaPath);
    if (devFallback && (env.SYNK_SHIELD_NATIVE === '0' || !present)) return loadFb();
    try { return { mode: 'native', addon: verifyAndLoadNative({ modulePath, shaPath, loader, fsImpl }) }; }
    catch (e) { return { mode: 'down', reason: 'INTEGRITY', detail: String(e.message || e) }; }
  }
  return loadFb();
}

const withTimeout = (p, ms) => {
  let t;
  // 시간 초과 타이머는 unref하지 않는다(엔진이 멈춰도 호출부가 반드시 TIMEOUT을 받는다). 끝나면 바로 해제한다
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(coded('TIMEOUT')), ms); })]).finally(() => clearTimeout(t));
};

// ───────────── 금고 잠금(순수 JS, vault.rs의 두 깃발 규약) ─────────────
const isPidAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/* 진행 중 격리 · 복원 표식(quarantine.ops/*.op) 수. ENOENT만 끝난 것으로 보고, 죽은 PID 표식만 회수한다.
 * JSON 파싱 오류 · EBUSY · EACCES 등 판독 불가 표식은 진행 중으로 센다. */
function liveOps(opsDir, { isAlive = isPidAlive } = {}) {
  let names;
  try { names = fs.readdirSync(opsDir); } catch (e) { if (e?.code === 'ENOENT') return 0; return 1; }
  let live = 0;
  for (const f of names) {
    const p = path.join(opsDir, f);
    let info;
    try { info = JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch (e) { if (e?.code === 'ENOENT') continue; live++; continue; }
    if (info && Number.isInteger(info.pid) && !isAlive(info.pid)) {
      try { fs.rmSync(p); } catch (e) { if (e?.code !== 'ENOENT') live++; }
      continue;
    }
    live++;
  }
  return live;
}

async function withQuarantineLock(qroot, fn, { timeoutMs = 30_000, isAlive } = {}) {
  fs.mkdirSync(qroot, { recursive: true });
  const lock = path.join(qroot, 'quarantine.lock');
  const started = Date.now();
  try {
    return await withExclusiveLock(lock, async () => {
      const ops = path.join(qroot, 'quarantine.ops');
      for (;;) {
        if (!liveOps(ops, { isAlive })) break;
        if (Date.now() - started > timeoutMs) throw coded('QUARANTINE_LOCKED');
        await new Promise(r => setTimeout(r, 25));
      }
      return fn();
    }, { timeoutMs, ...(isAlive ? { isAlive } : {}) });
  } catch (e) {
    if (e?.code === 'BUNDLE_LOCK_TIMEOUT') throw coded('QUARANTINE_LOCKED');
    throw e;
  }
}

const countSynkq = dir => {
  let n = 0;
  const walk = d => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { if (e.isDirectory()) walk(path.join(d, e.name)); else if (e.name.endsWith('.synkq')) n++; } };
  walk(dir);
  return n;
};

function safeSeg(s) { if (typeof s !== 'string' || !ID.test(s)) throw coded('INVALID_ARGUMENT'); return s; }

/* base 아래로 이어지는 폴더 하나하나가 링크(심볼릭 · 정션)가 아닌 실제 폴더인지. 링크를 거쳐 지우면 금고 밖 폴더가 통째로 지워진다.
 * 없는 폴더는 지울 것이 없으니 통과하고, 확인하지 못하면 지우지 않는다 */
function assertRealDirs(base, ...segs) {
  let cur = base;
  for (const s of segs) {
    cur = path.join(cur, s);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e?.code === 'ENOENT') return; throw coded('UNSAFE_PATH'); }
    if (st.isSymbolicLink() || !st.isDirectory()) throw coded('UNSAFE_PATH');
  }
}

/* 회원 · 칸 통째 삭제(순수 메인 JS). confirm은 호출부가 받은 뒤 부른다.
 * 칸 하나: compartmentId(비어 있지 않은 문자열). 회원 전체: wholeMember: true를 명시해야 한다(빈 칸 이름으로 회원 전체가 지워지지 않게).
 * revalidate: 잠금을 잡은 뒤 지우기 직전에 다시 부르는 확인(false면 AUTH_CHANGED).
 * confirmedCount: 확인 창에 보여 준 격리 파일 수. 잠금 안에서 다시 세어 그보다 늘었으면 지우지 않고 QUARANTINE_CHANGED.
 * beforeDelete: 위 확인을 모두 통과해 실제로 지우기 직전에 한 번 부르는 정리(메모리 · 감시). 잠금을 못 잡으면 불리지 않는다. */
async function wipeData({ userData, localAppData, memberHash, compartmentId, wholeMember = false, revalidate, confirmedCount, beforeDelete, lockTimeoutMs } = {}) {
  const m = `m-${safeSeg(memberHash)}`;
  const hasComp = compartmentId !== undefined && compartmentId !== null;
  if (hasComp) safeSeg(compartmentId);
  if (hasComp === (wholeMember === true)) throw coded('INVALID_ARGUMENT');
  const p = resolvePaths({ userData, localAppData });
  const qroot = path.join(p.localAppData, 'SYNK', 'Shield', 'quarantine');
  return withQuarantineLock(qroot, async () => {
    const scope = hasComp ? [m, compartmentId] : [m];
    const qdir = path.join(qroot, ...scope), udir = path.join(p.userData, 'Shield', ...scope);
    // 두 폴더를 모두 확인하고 격리 수까지 맞은 뒤에만 지우기 시작한다
    const check = () => {
      assertRealDirs(p.localAppData, 'SYNK', 'Shield', 'quarantine', ...scope);
      assertRealDirs(p.userData, 'Shield', ...scope);
      const n = countSynkq(qdir);
      if (Number.isInteger(confirmedCount) && n > confirmedCount) throw coded('QUARANTINE_CHANGED');
      return n;
    };
    check();
    if (typeof revalidate === 'function' && !(await revalidate())) throw coded('AUTH_CHANGED');
    if (typeof beforeDelete === 'function') await beforeDelete();
    // 정리를 기다린 사이 달라졌을 수 있으니 지우기 바로 앞에서 한 번 더 본다(여기부터 끝까지 동기)
    const removed = check();
    fs.rmSync(qdir, { recursive: true, force: true });
    fs.rmSync(udir, { recursive: true, force: true });
    return { ok: true, removedQuarantined: removed };
  }, Number.isFinite(lockTimeoutMs) ? { timeoutMs: lockTimeoutMs } : {});
}

// ───────────── MCP 설정 정밀 편집(withFileLock + 쓰기 직전 원본 해시 대조, .bak 덮어쓰기 없음) ─────────────
let motifLock = null;
function lockUtil() {
  if (motifLock) return motifLock;
  try { motifLock = require('../../../desktop/src/solio-motif-lock.cjs'); } catch { motifLock = null; }
  return motifLock;
}
const WRAP_MARK = 'mcp-wrap-stdio';
const samePath = (a, b) => typeof a === 'string' && typeof b === 'string' && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/* 표준 호스트 설정 경로(shield-mcp servers.rs known_configs와 같은 표). 감사와 편집이 같은 목록을 쓴다 */
function defaultMcpConfigs(home = os.homedir()) {
  return [
    { hostId: 'claude-desktop', path: path.join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json') },
    { hostId: 'claude-code', path: path.join(home, '.claude.json') },
    { hostId: 'cursor', path: path.join(home, '.cursor', 'mcp.json') },
    { hostId: 'windsurf', path: path.join(home, '.codeium', 'windsurf', 'mcp_config.json') },
    { hostId: 'gemini-cli', path: path.join(home, '.gemini', 'settings.json') },
    { hostId: 'antigravity', path: path.join(home, '.gemini', 'antigravity', 'mcp_config.json') },
    { hostId: 'codex', path: path.join(home, '.codex', 'config.toml') },
  ];
}

/* Shield가 만든 래퍼인지: 명령이 Shield CLI이고 인자 구조 전체가 [mark, --host, h, --server, s, --, cmd, ...] */
function isOwnedWrap(entry, cliPath) {
  const a = entry?.args;
  return Array.isArray(a) && a.length >= 7 && a[0] === WRAP_MARK && a[1] === '--host' && typeof a[2] === 'string' && a[2].length > 0
    && a[3] === '--server' && typeof a[4] === 'string' && a[4].length > 0 && a[5] === '--' && typeof a[6] === 'string' && a[6].length > 0
    && samePath(entry.command, cliPath);
}
function isWrapped(entry) { return Array.isArray(entry?.args) && entry.args[0] === WRAP_MARK; }
function wrapEntry(entry, { cliPath, hostId, serverName }) {
  if (!entry || typeof entry.command !== 'string' || isWrapped(entry)) return null;
  return { ...entry, command: cliPath, args: [WRAP_MARK, '--host', hostId, '--server', serverName, '--', entry.command, ...(Array.isArray(entry.args) ? entry.args : [])] };
}
/* who: { hostId, serverName }를 주면 래퍼에 적힌 호스트 · 서버 이름까지 정확히 같은 항목만 되돌린다 */
function unwrapEntry(entry, cliPath, who = null) {
  if (!isOwnedWrap(entry, cliPath)) return null;
  if (who && (entry.args[2] !== who.hostId || entry.args[4] !== who.serverName)) return null;
  const out = { ...entry, command: entry.args[6], args: entry.args.slice(7) };
  if (!out.args.length) delete out.args;
  return out;
}
/* 설정 안의 서버 묶음들. projectId는 렌더러에 경로를 보이지 않는 불투명 id(맨 위 묶음은 'root') */
function serversOf(json) {
  const found = [];
  if (isObj(json?.mcpServers)) found.push({ projectId: 'root', servers: json.mcpServers });
  if (isObj(json?.projects)) for (const [dir, p] of Object.entries(json.projects)) if (isObj(p?.mcpServers)) found.push({ projectId: `p-${sha256(dir).slice(0, 24)}`, servers: p.mcpServers });
  return found;
}
/* 읽은 원본으로 바꾸고, 쓰기 직전에 원본 해시를 다시 대조한다. 외부에서 바뀌었으면 쓰지 않고 충돌을 돌려준다(원본 보존).
 * mutate가 오류 객체를 돌려주면 쓰지 않고 그대로 돌려준다.
 * revalidate: 파일 잠금을 얻은 뒤 교체 바로 앞에서 부르는 동기 확인(오류 객체를 돌려주면 쓰지 않는다) */
async function editMcpConfig(file, mutate, { revalidate = () => null } = {}) {
  const lu = lockUtil();
  const run = async () => {
    const raw = fs.readFileSync(file, 'utf8');
    const before = sha256(raw);
    let json;
    try { json = JSON.parse(raw); } catch { return err('MCP_CONFIG_UNREADABLE'); }
    const changed = mutate(json);
    if (isObj(changed)) return changed;
    if (!changed) return { ok: true, changed: 0 };
    const out = JSON.stringify(json, null, 2) + (raw.endsWith('\n') ? '\n' : '');
    const stop = () => (sha256(fs.readFileSync(file, 'utf8')) !== before ? err('MCP_CONFIG_CHANGED') : revalidate() || null);
    const early = stop();
    if (early) return early;
    if (lu?.atomicWriteFile) {
      // 확인과 교체 사이에 이벤트 루프를 양보하지 않는 자리(beforeRename)에서 마지막으로 본다
      let halted = null;
      try { await lu.atomicWriteFile(file, out, { preserveMode: true, beforeRename: () => { halted = stop(); if (halted) throw coded(halted.error); } }); }
      catch (e) { if (halted) return halted; throw e; }
    } else {
      const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, out, { flag: 'wx' });
      const halted = stop();
      if (halted) { fs.rmSync(tmp, { force: true }); return halted; }
      fs.renameSync(tmp, file);
    }
    return { ok: true, changed };
  };
  return lu?.withFileLock ? lu.withFileLock(`${file}.synk-shield.lock`, run) : run();
}

/* AI 도구 설정에 실행 경로로 적을 Shield CLI가 설치본 그대로인지(같은 폴더의 synk-shield-cli.sha256 핀과 실제 파일 해시 대조) */
function cliIntact(cliPath, shaPath = path.join(path.dirname(cliPath), 'synk-shield-cli.sha256')) {
  try {
    const st = fs.lstatSync(cliPath);
    if (!st.isFile() || st.isSymbolicLink()) return false;
    const pin = fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0];
    return HEX64.test(pin) && sha256(fs.readFileSync(cliPath)) === pin;
  } catch { return false; }
}

// ───────────── 호스트 점검 항목 ─────────────
const textOr = (...v) => v.find(x => typeof x === 'string' && x) || '';
/* 항목마다 안정된 id를 붙인다. 엔진이 준 id를 그대로 쓰고, 없으면 host:종류:이름. 여러 브라우저 · 프로필에 같은 확장이 있어
 * 겹치면 브라우저 · 프로필 · 사유까지 붙여 나눈다(하나를 닫았을 때 다른 프로필의 항목까지 닫히지 않게) */
function hostItemIds(items) {
  const cut = s => (s.length <= 400 ? s : `host:${sha256(s)}`);
  const base = items.map(i => cut(typeof i.id === 'string' && i.id ? i.id : `host:${textOr(i.kind)}:${textOr(i.name, i.label, i.code)}`));
  const count = list => list.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
  const n1 = count(base);
  const full = items.map((i, k) => (n1.get(base[k]) === 1 ? base[k] : cut([base[k], i.browser, i.profile, i.file, i.reason].map(x => textOr(x)).join(':'))));
  const seen = new Map();
  return full.map(id => { const n = (seen.get(id) || 0) + 1; seen.set(id, n); return n === 1 ? id : `${id}#${n}`; });
}
/* 닫을 때의 상태. 다시 점검해 상태나 사유가 달라지면 예전 「확인함」을 이어 쓰지 않는다 */
const hostState = i => [i.status, i.code, i.reason].map(x => textOr(x)).join('|');
const strings = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []);

// ───────────── 브리지 ─────────────
function createShieldBridge(opts = {}) {
  const {
    ipcMain = null,
    getAccount = () => null,
    confirm = async () => false,
    pickPath = async () => null,
    send = () => {},
    paths = {},
    platform = process.platform,
    packaged,
    allowFallback = false,
    env = process.env,
    native = {},
    pcAudit = null,
    updater = null,
    mcpConfigs = null,
    cliPath = null,
    openExternal = null,
    home = os.homedir(),
    now = () => Date.now(),
    watch = fs.watch,
  } = opts;
  const loadFallback = native.loadFallback || opts.loadFallback;
  const { userData, localAppData } = resolvePaths(paths);
  const shieldRoot = path.join(localAppData, 'SYNK', 'Shield');
  const mcpState = path.join(shieldRoot, 'mcp');
  const cli = cliPath || path.join(shieldRoot, 'bin', 'synk-shield-cli.exe');

  let engine = { mode: 'pending' };
  let ready = null;
  const picks = new Map();
  const findings = new Map();
  /* 회원/칸 → (호스트 점검 항목 id → 닫을 때의 상태) */
  const dismissedHostIds = new Map();
  const scans = new Map();
  const jobs = new Map();
  const watchers = new Map();
  const configQueues = new Map();
  let generation = 0;
  /* 삭제 순번은 회원 · 칸별로 따로 센다(칸 B 삭제가 칸 A의 감시 · 진행 작업을 무효로 만들지 않게) */
  const memberWipeSeq = new Map();
  const compWipeSeq = new Map();
  const seqOf = a => `${memberWipeSeq.get(a.memberHash) || 0}.${compWipeSeq.get(`${a.memberHash}/${a.compartmentId}`) || 0}`;
  let lastHost = null;
  let clipboardTimer = null;
  let appliedRules = null;
  let runtime = { watchers: 0, clipboardGuard: { on: false, error: null } };

  const ensure = () => (ready ||= selectEngine({ platform, packaged, allowFallback, env, modulePath: native.modulePath, shaPath: native.shaPath, loader: native.loader, fsImpl: native.fsImpl, loadFallback })
    .then(e => { engine = e; try { fs.mkdirSync(shieldRoot, { recursive: true }); } catch { /* 금고 호출이 정직하게 실패한다 */ } return e; }));

  /* 엔진 호출. pool: 'sync'|'scan'|'pii'. 오류 · 시간 초과는 폴백으로 바꿔 타지 않고 그대로 돌려준다 */
  async function call(pool, req, timeoutMs = pool === 'pii' ? PII_TIMEOUT_MS : SCAN_TIMEOUT_MS) {
    await ensure();
    if (engine.mode === 'down') return err('EGRESS_GUARD_DOWN');
    try {
      if (engine.mode === 'native') {
        const json = JSON.stringify(req);
        const raw = pool === 'sync' ? engine.addon.run(json) : await withTimeout(pool === 'scan' ? engine.addon.runScanAsync(json) : engine.addon.runPiiAsync(json), timeoutMs);
        const out = JSON.parse(raw);
        if (out?.error === 'busy') return err('ENGINE_BUSY');
        return out;
      }
      if (typeof engine.fallback?.run !== 'function') return err('UNSUPPORTED_ON_PLATFORM');
      const out = engine.fallback.run(req);
      return out?.error === 'UNKNOWN_OP' ? err('UNSUPPORTED_ON_PLATFORM') : out;
    } catch (e) {
      if (pool === 'pii') return err('EGRESS_GUARD_DOWN');
      return err(e?.code === 'TIMEOUT' ? 'TIMEOUT' : 'ENGINE_ERROR');
    }
  }

  const account = () => {
    const a = getAccount();
    if (!a || !a.memberHash || !a.compartmentId) return null;
    if (!ID.test(a.memberHash) || !ID.test(a.compartmentId)) return null;
    return a;
  };
  const vaultReq = a => ({ vaultRoot: shieldRoot, member: a.memberHash, compartment: a.compartmentId });
  const configPath = a => path.join(userData, 'Shield', `m-${a.memberHash}`, a.compartmentId, 'config.json');
  /* 필드마다 타입을 본다. "false" 같은 글자가 켜짐으로 읽히거나 모양이 틀린 감시 목록이 조용히 빠지지 않게, 하나라도 틀리면 손상으로 본다 */
  const CONFIG_FIELDS = {
    downloadGuard: bool, clipboardGuard: bool, shortcut: oneOf('Ctrl+Alt+Shift+V'),
    watchedDirs: x => Array.isArray(x) && x.every(w => isObj(w) && idStr(w.id) && typeof w.path === 'string' && w.path.length > 0 && (w.name === undefined || typeof w.name === 'string')),
  };
  const validConfig = j => isObj(j) && Object.entries(CONFIG_FIELDS).every(([k, check]) => !Object.hasOwn(j, k) || check(j[k]));
  const DEFAULT_CONFIG = () => ({ downloadGuard: false, clipboardGuard: false, shortcut: 'Ctrl+Alt+Shift+V', watchedDirs: [] });
  /* 설정 읽기. 파일 없음만 기본값이고, 손상 · 판독 불가는 기본값으로 덮지 않도록 CONFIG_UNREADABLE을 던진다(원본 보존) */
  const readConfig = a => {
    let raw;
    try { raw = fs.readFileSync(configPath(a), 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return DEFAULT_CONFIG(); throw coded('CONFIG_UNREADABLE'); }
    let j;
    try { j = JSON.parse(raw); } catch { throw coded('CONFIG_UNREADABLE'); }
    if (!validConfig(j)) throw coded('CONFIG_UNREADABLE');
    return { ...DEFAULT_CONFIG(), ...j };
  };
  /* 표시용: 손상이면 기본값으로 보여 주되 오류를 함께 돌려준다(파일은 건드리지 않는다) */
  const peekConfig = a => { try { return { cfg: readConfig(a), error: null }; } catch (e) { return { cfg: DEFAULT_CONFIG(), error: e?.code || 'CONFIG_UNREADABLE' }; } };
  const sameAccount = (a, b) => !!a && !!b && a.memberHash === b.memberHash && a.compartmentId === b.compartmentId;
  const writeConfig = (a, c) => {
    const p = configPath(a);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.${randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(c, null, 2));
    // 원자 쓰기 직전 계정 · 칸 재확인
    if (!sameAccount(account(), a)) { fs.rmSync(tmp, { force: true }); throw coded('AUTH_CHANGED'); }
    fs.renameSync(tmp, p);
  };

  /* 1회용 pickId(5분), 고른 회원 · 칸에 묶는다 */
  function takePick(pickId, kind, a) {
    const p = picks.get(pickId);
    picks.delete(pickId);
    if (!p || p.expires < now() || (kind && p.kind !== kind)) return null;
    if (a && (p.member !== a.memberHash || p.compartment !== a.compartmentId)) return null;
    return p;
  }

  /* 세대 · 계정 · 삭제 순번이 시작 때와 같은가(대기 뒤 변경 직전 재검증) */
  const genOk = (g, a, w = seqOf(a)) => g === generation && w === seqOf(a) && sameAccount(account(), a);
  const findingView = f => ({ findingId: f.findingId, tab: f.tab, status: f.status, code: f.code, kindKey: f.kindKey || '', name: f.name, title: f.title, rules: f.rules, dismissed: !!f.dismissed, preview: f.preview, line: f.line });
  const hostItems = (a, list) => {
    const items = (Array.isArray(list) ? list : []).filter(isObj);
    const ids = hostItemIds(items);
    const closed = dismissedHostIds.get(`${a.memberHash}/${a.compartmentId}`);
    return items.map((i, k) => ({
      id: ids[k], kind: i.kind, name: i.name || i.label || i.id || null, status: i.status, code: i.code || null,
      detail: textOr(i.detail), extra: Array.isArray(i.extra) ? strings(i.extra) : strings(i.sensitivePermissions),
      dismissed: i.dismissed === true || closed?.get(ids[k]) === hostState(i),
    }));
  };
  function dismissHostItem(a, id) {
    const list = (lastHost?.items || []).filter(isObj);
    const k = hostItemIds(list).indexOf(id);
    if (k < 0) return false;
    const key = `${a.memberHash}/${a.compartmentId}`;
    if (!dismissedHostIds.has(key)) dismissedHostIds.set(key, new Map());
    dismissedHostIds.get(key).set(id, hostState(list[k]));
    return true;
  }
  function addFinding(a, base) {
    const findingId = opaque('f');
    const f = { ...base, findingId, member: a.memberHash, compartment: a.compartmentId, at: now() };
    findings.set(findingId, f);
    return f;
  }

  /* 업데이터가 설치한 yara-core 번들을 엔진 규칙으로 올린다(설치본이 바뀔 때만) */
  async function syncRulesBundle() {
    await ensure();
    if (engine.mode !== 'native') return null;
    const p = updater?.payloadPath?.('yara-core') || null;
    if (p === appliedRules) return p;
    if (!p) { if (appliedRules) await call('sync', { op: 'rules-reset' }); appliedRules = null; return null; }
    let text;
    try { text = fs.readFileSync(p, 'utf8'); } catch { return appliedRules; }
    const r = await call('sync', { op: 'rules-set', text });
    if (r.ok) appliedRules = p;
    return appliedRules;
  }

  const mcpConfigList = () => {
    const injected = typeof mcpConfigs === 'function' ? mcpConfigs() : mcpConfigs;
    return (Array.isArray(injected) ? injected : defaultMcpConfigs(home)).filter(c => c && typeof c.hostId === 'string' && typeof c.path === 'string');
  };

  /* 회원 · 칸별 설정 직렬화 */
  function serial(key, fn) {
    const prev = configQueues.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => {});
    configQueues.set(key, tail);
    tail.then(() => { if (configQueues.get(key) === tail) configQueues.delete(key); });
    return next;
  }

  /* 현재 계정 설정대로 폴더 감시 · 클립보드 가드를 실제 기동하고 결과를 runtime에 남긴다 */
  async function applyRuntime(a) {
    const { cfg, error } = peekConfig(a);
    if (error) {
      // 설정 손상: 아무것도 기동하지 않고 오류를 남긴다(기본값으로 덮어쓰지 않는다)
      runtime = { watchers: watchers.size, clipboardGuard: { on: false, error }, configError: error };
      return runtime;
    }
    syncWatchers(a, cfg);
    runtime = { watchers: watchers.size, clipboardGuard: { on: false, error: null } };
    if (cfg.clipboardGuard) {
      if (platform !== 'win32' || engine.mode !== 'native') runtime.clipboardGuard.error = 'UNSUPPORTED_ON_PLATFORM';
      else {
        const r = await call('sync', { op: 'clipboard-guard', on: true, member: a.memberHash, compartment: a.compartmentId });
        if (r.ok && sameAccount(account(), a)) { setClipboardPolling(true); runtime.clipboardGuard.on = true; }
        else runtime.clipboardGuard.error = r.error || 'AUTH_CHANGED';
      }
    }
    return runtime;
  }

  async function stopClipboardGuard() {
    setClipboardPolling(false);
    if (platform === 'win32' && engine.mode === 'native') return call('sync', { op: 'clipboard-guard', on: false });
    return { ok: true };
  }
  function closeWatchers() {
    for (const w of watchers.values()) { try { w.close(); } catch { /* 이미 닫힘 */ } }
    watchers.clear();
  }

  /* 회원 · 칸 범위의 메모리 · 감시를 정리하고 디스크를 지운다.
   * 금고 잠금을 먼저 얻고 나서 정리한다. 잠금을 못 얻으면(QUARANTINE_LOCKED) 발견 목록 · 감시 · 대응표가 모두 그대로 남아
   * 「화면은 비었는데 파일은 남은」 어긋난 상태가 되지 않는다. */
  async function wipeScoped(memberHash, compartmentId, { revalidate, confirmedCount } = {}) {
    safeSeg(memberHash);
    const whole = compartmentId === null;
    if (!whole) safeSeg(compartmentId);
    const inScope = (m, c) => m === memberHash && (whole || c === compartmentId);
    await ensure();
    let clearFail = null;
    const beforeDelete = async () => {
      // 진행 중 작업의 결과 재등록 차단: 지우는 범위(회원 전체 또는 그 칸)의 순번만 올린다
      if (whole) memberWipeSeq.set(memberHash, (memberWipeSeq.get(memberHash) || 0) + 1);
      else { const k = `${memberHash}/${compartmentId}`; compWipeSeq.set(k, (compWipeSeq.get(k) || 0) + 1); }
      for (const [id, f] of findings) if (inScope(f.member, f.compartment)) findings.delete(id);
      for (const [id, p] of picks) if (inScope(p.member, p.compartment)) picks.delete(id);
      for (const key of dismissedHostIds.keys()) { const [m, c] = key.split('/'); if (inScope(m, c)) dismissedHostIds.delete(key); }
      for (const j of jobs.values()) if (inScope(j.member, j.compartment)) j.cancelled = true;
      const cur = account();
      const curIn = !!cur && inScope(cur.memberHash, cur.compartmentId);
      if (curIn) {
        closeWatchers();
        await stopClipboardGuard();
        lastHost = null;
        runtime = { watchers: 0, clipboardGuard: { on: false, error: null } };
      }
      // 지금 활성 회원이 범위에 들면 게이트웨이 풀까지 통째로 비운다(게이트웨이 핸들은 회원 · 칸에 묶이지 않고 활성 회원 것이다).
      // 다른 회원을 지울 때는 그 회원의 대응표만 비워 활성 회원의 것을 건드리지 않는다.
      // 비우기 실패는 숨기지 않는다. 엔진이 처음부터 내려가 있으면(풀이 생길 수 없음) 실패로 보지 않는다
      const cleared = await call('sync', curIn ? { op: 'pii-clear', scope: 'all' }
        : whole ? { op: 'pii-clear', scope: 'member', member: memberHash }
          : { op: 'pii-clear', scope: 'clipboard', member: memberHash, compartment: compartmentId });
      clearFail = engine.mode === 'down' || cleared?.ok ? null : cleared || {};
    };
    const out = await wipeData({ userData, localAppData, memberHash, ...(whole ? { wholeMember: true } : { compartmentId }), revalidate, confirmedCount, beforeDelete, lockTimeoutMs: opts.quarantineLockTimeoutMs });
    if (clearFail) return { ...out, ok: false, error: 'PII_CLEAR_FAILED', cause: clearFail.error || null };
    return out;
  }

  /* 확인 창 뒤 실제 변경 직전 재검증 */
  const recheck = (g, a, w) => (genOk(g, a, w) ? null : err('AUTH_CHANGED'));

  /* 화면으로 보낼 금고 목록: 원본 대조용 해시는 메인에만 둔다 */
  const vaultView = r => (r.ok ? { ...r, items: (r.items || []).map(({ originalSha256, ...x }) => x) } : r);
  /* 격리 · 복원이 시간 초과로 끝났을 때 금고 목록으로 상태를 확인해 정직하게 알린다.
   * inVault: true(확인됨) · false(끝났고 금고에 없음) · null(아직 진행 중이거나 확인하지 못함) */
  async function unconfirmed(a, match, targetId = null) {
    const list = await call('sync', { op: 'vault-list', ...vaultReq(a) });
    if (!list.ok) return err('OPERATION_UNCONFIRMED', { targetId, inVault: null });
    const hit = (list.items || []).find(match);
    const busy = liveOps(path.join(shieldRoot, 'quarantine', 'quarantine.ops')) > 0;
    return err('OPERATION_UNCONFIRMED', { targetId: hit?.id || targetId, inVault: hit ? true : busy ? null : false });
  }
  /* 격리 요청. 시간이 다 됐으면 이 요청 뒤에 새로 생긴 금고 항목 가운데 원본(내용 해시 · 이름)이 같은 것을 찾아 판정한다 */
  async function quarantineFile(a, f, extra = {}) {
    const list = await call('sync', { op: 'vault-list', ...vaultReq(a) });
    const before = list.ok ? new Set((list.items || []).map(x => x.id)) : null;
    const r = await call('scan', { op: 'quarantine', ...vaultReq(a), path: f.path, expectIdentity: f.identity || null, rule: f.rule || null, ...extra });
    if (r.error !== 'TIMEOUT') return r;
    if (!before) return err('OPERATION_UNCONFIRMED', { targetId: null, inVault: null });
    const hash = f.identity?.fullSha256;
    return unconfirmed(a, x => !x.error && !before.has(x.id) && x.name === path.basename(f.path) && (!hash || !x.originalSha256 || x.originalSha256 === hash));
  }

  // ───── 채널 처리기 ─────
  const handlers = {
    'synk:shield-snapshot': async (args, a) => {
      if (!only(args, {})) return err('INVALID_ARGUMENT');
      await ensure();
      const { cfg, error: cfgError } = peekConfig(a);
      const mine = [...findings.values()].filter(f => f.member === a.memberHash && f.compartment === a.compartmentId);
      const nat = engine.mode === 'native';
      const down = engine.mode === 'down';
      const [vault, pending, policies, pins, ttl] = await Promise.all([
        // 엔진 무결성 실패면 금고를 「0건」으로 보이지 않고 미확인(count: null)으로 둔다
        nat ? call('sync', { op: 'vault-list', ...vaultReq(a) }) : down ? err('EGRESS_GUARD_DOWN') : { ok: true, items: [], otherCompartments: 0 },
        nat ? call('sync', { op: 'mcp-pending-list', stateDir: mcpState }) : { ok: true, pending: [] },
        nat ? call('sync', { op: 'mcp-policy-list', stateDir: mcpState }) : { ok: true, policies: [] },
        nat ? call('sync', { op: 'mcp-pins-list', stateDir: mcpState }) : { ok: true, servers: [] },
        call('sync', { op: 'pii-ttl', member: a.memberHash, compartment: a.compartmentId }),
      ]);
      // 개별 조회 실패는 0건 · 정상으로 덮지 않고 미확인으로 알린다
      const issues = [];
      if (!vault.ok) issues.push({ area: 'vault', status: 'unknown', code: vault.error || 'VAULT_UNAVAILABLE' });
      if (cfgError) issues.push({ area: 'config', status: 'unknown', code: cfgError });
      for (const [area, r] of [['mcp-pending', pending], ['mcp-policy', policies], ['mcp-pins', pins]]) if (!r.ok) issues.push({ area, status: 'unknown', code: r.error || 'MCP_STATE_UNAVAILABLE' });
      const bundles = updater?.status?.() || {};
      // 설치한 규칙의 서명 · 본문이 맞지 않으면 내장 규칙으로 조용히 넘어가지 않고 갱신이 필요하다고 알린다
      const stale = Object.values(bundles).some(b => b?.stale || b?.integrityFailed);
      for (const [id, b] of Object.entries(bundles)) if (b?.integrityFailed || b?.stateUnreadable) issues.push({ area: `bundle-${id}`, status: 'unknown', code: b.integrityFailed ? 'BUNDLE_INTEGRITY_FAILED' : 'BUNDLE_STATE_UNREADABLE' });
      // 아직 PC 점검을 한 번도 돌리지 않았으면 「확인된 위험 없음」이라 말하지 않는다(미확인으로 둔다)
      const host = lastHost ? hostItems(a, lastHost.items) : null;
      const items = [...mine, ...(host || [{ status: 'unknown', code: 'NOT_SCANNED_YET' }]), ...issues].map(x => ({ status: x.status, dismissed: !!x.dismissed }));
      const signal = nat ? await call('sync', { op: 'signal', items, bundleStale: stale }) : null;
      const tampered = !!(pending.tampered || policies.tampered || pins.tampered);
      return {
        ok: true,
        engine: { mode: engine.mode, notice: engine.mode === 'fallback' ? COPY.fallback : engine.mode === 'down' ? COPY.integrity : null },
        integrityFailed: engine.mode === 'down',
        fallback: engine.mode === 'fallback',
        protection: { on: engine.mode === 'native', tray: trayLabel() },
        tray: engine.mode === 'native' ? 'on' : 'off',
        toggles: { downloadGuard: !!cfg.downloadGuard, clipboardGuard: !!cfg.clipboardGuard, shortcut: cfg.shortcut || 'Ctrl+Alt+Shift+V' },
        runtime: { watchers: runtime.watchers, clipboardGuard: { ...runtime.clipboardGuard } },
        bundles, bundleStale: stale,
        pendingFindings: mine.filter(f => !f.dismissed && f.status !== 'ok').map(f => f.findingId),
        findings: mine.map(findingView),
        host: lastHost ? { items: host, at: lastHost.at } : null,
        pendingPins: (pending.pending || []).filter(p => p.status !== 'rejected').map(p => ({ pendingId: p.pendingId, serverKey: p.serverKey, server: p.server || null, category: p.category, reason: p.reason, diff: p.diff })),
        watchedDirs: (cfg.watchedDirs || []).map(w => ({ id: w.id, name: w.name })),
        mcpPolicies: (Array.isArray(policies.policies) ? policies.policies : Object.entries(policies.policies || {}).map(([serverKey, x]) => (isObj(x) ? { serverKey, ...x } : { serverKey, mode: x })))
          .map(p => ({ serverKey: p.serverKey, name: p.server || p.name || null, mode: p.mode })),
        mcpTampered: tampered,
        vault: vault.ok ? { count: (vault.items || []).length, otherCompartments: vault.otherCompartments || 0, items: vaultView(vault).items } : { count: null, otherCompartments: null, items: [], error: vault.error || 'VAULT_UNAVAILABLE' },
        issues,
        clipboardTtlMs: ttl?.active ? ttl.leftMs : 0,
        signal: signal?.ok ? { level: signal.level, color: signal.color, badge: signal.badge } : { level: 'unknown' },
      };
    },

    'synk:shield-scan-host': async (args, a, g) => {
      const v = only(args, { includeBrowserExt: bool });
      if (!v) return err('INVALID_ARGUMENT');
      const scanId = opaque('s');
      const w = seqOf(a);
      const job = (async () => {
        const checks = typeof pcAudit === 'function' ? await pcAudit().catch(() => null) : null;
        const r = await call('scan', { op: 'host-scan', includeBrowserExt: v.includeBrowserExt !== false, pcAudit: checks ? { checks } : null });
        if (!genOk(g, a, w)) return; // 계정 전환 · 삭제 뒤 도착한 결과는 버린다
        if (r.ok) lastHost = { items: r.items, at: now() };
        send('synk:shield-progress', { scanId, kind: 'host', phase: 'done', ok: !!r.ok, error: r.error || null, signal: r.signal || null, items: r.ok ? hostItems(a, r.items) : [] });
      })();
      scans.set(scanId, job);
      job.finally(() => scans.delete(scanId));
      return { ok: true, scanId, generation: g };
    },

    'synk:shield-scan-path': async (args, a, g) => {
      const v = only(args, { action: oneOf('pick', 'start', 'cancel'), kind: oneOf('file', 'dir', 'any'), pickId: idStr, mode: oneOf('yara', 'secrets', 'cve', 'all'), scanId: idStr });
      if (!v || !v.action) return err('INVALID_ARGUMENT');
      if (v.action === 'pick') {
        const kind = v.kind || 'file';
        const p = await pickPath({ kind });
        if (!p) return { ok: true, cancelled: true };
        // UNC · 원격 · 장치 경로는 stat 전에 거부한다(stat만으로도 SMB 접속이 일어난다)
        if (isRemotePath(p)) return err('UNSAFE_PATH');
        let picked = kind;
        if (kind === 'any') { try { picked = fs.statSync(p).isDirectory() ? 'dir-any' : 'file'; } catch { picked = 'file'; } }
        const pickId = opaque('p');
        picks.set(pickId, { path: p, kind: picked, member: a.memberHash, compartment: a.compartmentId, expires: now() + PICK_TTL_MS });
        return { ok: true, pickId, name: path.basename(p) };
      }
      if (v.action === 'cancel') {
        if (!v.scanId) return err('INVALID_ARGUMENT');
        const j = jobs.get(v.scanId);
        // 이미 끝났거나 모르는 검사면 취소할 것이 없다. 다른 회원 · 칸의 검사는 엔진에 취소를 넘기지도 않는다
        if (!j) return { ok: true, cancelled: false };
        if (j.member !== a.memberHash || j.compartment !== a.compartmentId) return err('SCAN_NOT_FOUND');
        j.cancelled = true;
        const r = await call('sync', { op: 'scan-cancel', scanId: v.scanId });
        return r.ok ? { ok: true, cancelled: true } : r;
      }
      const pick = v.pickId && takePick(v.pickId, null, a);
      if (!pick) return err('PICK_EXPIRED');
      const mode = v.mode || 'all';
      const scanId = opaque('s');
      const w = seqOf(a);
      const state = { cancelled: false, member: a.memberHash, compartment: a.compartmentId };
      jobs.set(scanId, state);
      const live = () => !state.cancelled && genOk(g, a, w);
      const job = (async () => {
        const out = [];
        const base = path.basename(pick.path);
        if ((mode === 'yara' || mode === 'all') && live()) {
          await syncRulesBundle();
          const r = await call('scan', { op: 'scan-path', path: pick.path, scanId, allFiles: pick.kind === 'file', rulesPath: updater?.payloadPath?.('yara-core') || undefined });
          if (!r.ok) out.push({ tab: 'pc', status: 'unknown', code: r.error, name: base });
          for (const it of r.items || []) if (it.status !== 'ok') out.push({ tab: 'pc', status: it.status, code: it.code, kindKey: it.status === 'danger' ? 'threat' : '', name: it.name, path: it.path, identity: it.identity, rules: (it.rules || []).map(x => x.rule), rule: it.rules?.[0]?.rule || null });
        }
        if ((mode === 'secrets' || mode === 'all') && live()) {
          const r = await call('scan', { op: 'vuln-secrets', path: pick.path, scanId });
          if (!r.ok) out.push({ tab: 'apps', status: 'unknown', code: r.error, kindKey: 'secret', name: base });
          for (const f of r.findings || []) out.push({ tab: 'apps', status: f.severity === 'danger' ? 'danger' : 'caution', code: f.code, kindKey: 'secret', name: path.basename(String(f.file || '')), line: f.line, preview: f.preview, title: f.label });
        }
        if ((mode === 'cve' || mode === 'all') && live()) {
          const index = updater?.payloadPath?.('osv-index') || undefined;
          const r = await call('scan', { op: 'vuln-lockfiles', path: pick.path, scanId, ...(index ? { index } : {}) });
          if (!r.ok) out.push({ tab: 'apps', status: 'unknown', code: r.error, name: base });
          for (const f of r.findings || []) out.push({ tab: 'apps', status: f.severity === 'danger' ? 'danger' : f.code === 'GO_INDIRECT_CHECK' ? 'unknown' : 'caution', code: (f.flags || []).includes('SEVERITY_UNSPECIFIED') ? 'SEVERITY_UNSPECIFIED' : f.code, name: f.package || f.name || null, title: f.id || null });
        }
        if (!genOk(g, a, w)) return;
        if (state.cancelled) { send('synk:shield-progress', { scanId, kind: 'path', phase: 'cancelled', findings: [] }); return; }
        const views = out.map(f => findingView(addFinding(a, f)));
        send('synk:shield-progress', { scanId, kind: 'path', phase: 'done', findings: views });
      })();
      scans.set(scanId, job);
      job.finally(() => { scans.delete(scanId); jobs.delete(scanId); });
      return { ok: true, scanId, generation: g };
    },

    'synk:shield-scan-mcp': async (args, a, g) => {
      const v = only(args, { action: oneOf('audit', 'wrap', 'unwrap', 'restore-all', 'reset-pins'), hostId: idStr, serverName: str(200), projectId: idStr });
      if (!v || !v.action) return err('INVALID_ARGUMENT');
      // 하나만 되돌리는 해제는 호스트와 서버를 모두 짚어야 한다(여러 AI 도구의 같은 이름 서버까지 풀리지 않게)
      if (v.action === 'unwrap' && !(v.hostId && v.serverName)) return err('INVALID_ARGUMENT');
      if (v.projectId !== undefined && v.action !== 'unwrap') return err('INVALID_ARGUMENT');
      const configs = mcpConfigList();
      if (v.action === 'audit') return call('scan', { op: 'mcp-audit', configs, home, stateDir: mcpState });
      await ensure();
      if (v.action === 'wrap' && !(platform === 'win32' && engine.mode === 'native' && fs.existsSync(cli))) return err('UNSUPPORTED_ON_PLATFORM');
      const w = seqOf(a);
      const target = v.action === 'restore-all' ? {} : { ...(v.hostId ? { hostId: v.hostId } : {}), ...(v.serverName ? { serverName: v.serverName } : {}) };
      const single = Object.keys(target).length > 0;
      if (!(await confirm({ kind: 'mcp', action: v.action, message: COPY.osShared, scope: single ? 'server' : 'all', ...target }))) return err('CANCELLED');
      const stale = recheck(g, a, w);
      if (stale) return stale;
      if (v.action === 'reset-pins') {
        if (!single) return call('sync', { op: 'mcp-reset-pins', all: true, stateDir: mcpState });
        // 짚은 서버만 초기화한다(다른 서버의 확인 기록과 보류는 그대로). 장부가 깨졌으면 전체 초기화만 풀 수 있다
        const pins = await call('sync', { op: 'mcp-pins-list', stateDir: mcpState });
        if (!pins.ok) return pins;
        if (pins.tampered || pins.stateError) return err(pins.stateError || 'MCP_PIN_TAMPERED');
        const hits = (pins.servers || []).filter(s => (!v.hostId || s.host === v.hostId) && (!v.serverName || s.server === v.serverName));
        if (!hits.length) return err('MCP_SERVER_NOT_FOUND');
        let reset = 0;
        for (const s of hits) {
          const again = recheck(g, a, w);
          if (again) return again;
          const r = await call('sync', { op: 'mcp-reset-pins', serverKey: s.serverKey, stateDir: mcpState });
          if (!r.ok) return { ...r, reset };
          reset++;
        }
        return { ok: true, scope: 'server', reset };
      }
      // 설정 파일에 실행 경로로 적기 직전에 CLI가 설치본 그대로인지 확인한다(바꿔치기된 파일을 모든 AI 도구가 실행하게 두지 않는다)
      if (v.action === 'wrap' && !cliIntact(cli, native.cliShaPath)) return err('EGRESS_GUARD_DOWN', { reason: 'CLI_INTEGRITY' });
      const targets = configs.filter(c => !v.hostId || c.hostId === v.hostId).filter(c => /\.json$/i.test(c.path) && fs.existsSync(c.path));
      let changed = 0, matched = 0;
      for (const c of targets) {
        const r = await editMcpConfig(c.path, json => {
          let n = 0;
          const groups = serversOf(json);
          if (v.action === 'unwrap') {
            const who = { hostId: c.hostId, serverName: v.serverName };
            const hits = groups.filter(x => Object.hasOwn(x.servers, v.serverName) && (v.projectId === undefined || x.projectId === v.projectId));
            matched += hits.length;
            const own = hits.map(x => ({ ...x, next: unwrapEntry(x.servers[v.serverName], cli, who) })).filter(x => x.next);
            // 같은 이름이 여러 프로젝트에 있으면 어느 것인지 짚을 때까지 아무것도 풀지 않는다
            if (own.length > 1) return err('MCP_SERVER_AMBIGUOUS', { projectIds: own.map(x => x.projectId) });
            for (const x of own) { x.servers[v.serverName] = x.next; n++; }
            return n;
          }
          for (const { servers } of groups) {
            for (const [name, entry] of Object.entries(servers)) {
              if (v.action !== 'restore-all' && v.serverName && name !== v.serverName) continue;
              matched++;
              const next = v.action === 'wrap' ? wrapEntry(entry, { cliPath: cli, hostId: c.hostId, serverName: name }) : unwrapEntry(entry, cli);
              if (next) { servers[name] = next; n++; }
            }
          }
          return n;
        }, { revalidate: () => recheck(g, a, w) }); // 파일 잠금을 기다리는 동안 계정이 바뀌었으면 그 파일부터 쓰지 않는다
        if (!r.ok) return { ...r, changed };
        changed += r.changed;
      }
      if (v.serverName && v.action !== 'restore-all' && matched === 0) return err('MCP_SERVER_NOT_FOUND');
      return { ok: true, changed };
    },

    'synk:shield-approve-mcp-pin': async (args, a, g) => {
      const v = only(args, { pendingId: idStr, decision: oneOf('approve', 'reject') });
      if (!v || !v.pendingId || !v.decision) return err('INVALID_ARGUMENT');
      const w = seqOf(a);
      if (!(await confirm({ kind: 'mcp-pin', decision: v.decision, message: v.decision === 'approve' ? `${COPY.rugPull}\n${COPY.osShared}` : COPY.osShared }))) return err('CANCELLED');
      const stale = recheck(g, a, w);
      if (stale) return stale;
      return call('sync', { op: 'mcp-approve', pendingId: v.pendingId, decision: v.decision, stateDir: mcpState });
    },

    'synk:shield-pii-mask': async (args, a) => {
      const v = only(args, { text: textMax, mode: oneOf('preview') });
      if (!v || typeof v.text !== 'string') return err('INVALID_ARGUMENT');
      const r = await call('pii', { op: 'pii-mask', text: v.text, mode: 'clipboard', member: a.memberHash, compartment: a.compartmentId });
      return r.ok ? { ok: true, masked: r.masked, handle: r.handle, found: r.found, count: r.count } : r;
    },

    'synk:shield-pii-unmask': async (args, a) => {
      const v = only(args, { text: textMax, handle: str(64), extendTtl: bool });
      if (!v) return err('INVALID_ARGUMENT');
      const scope = { member: a.memberHash, compartment: a.compartmentId };
      if (v.extendTtl) {
        const r = await call('sync', { op: 'pii-extend', ...scope });
        if (typeof v.text !== 'string') return r;
      }
      if (typeof v.text !== 'string') return err('INVALID_ARGUMENT');
      return call('pii', { op: 'pii-unmask', text: v.text, mode: 'clipboard', ...scope });
    },

    'synk:shield-pii-clear': async (args, a) => {
      if (!only(args, { handle: str(64) })) return err('INVALID_ARGUMENT');
      // 현재 칸 클립보드 풀만(게이트웨이 풀 불간섭)
      return call('sync', { op: 'pii-clear', scope: 'clipboard', member: a.memberHash, compartment: a.compartmentId });
    },

    'synk:shield-quarantine-act': async (args, a, g) => {
      const v = only(args, { action: oneOf('list', 'quarantine', 'restore', 'delete'), targetId: idStr, conflictMode: oneOf('rename-copy'), pickId: idStr });
      if (!v || !v.action) return err('INVALID_ARGUMENT');
      await ensure();
      // 무결성 실패(down)면 목록도 「0건」이 아니라 EGRESS_GUARD_DOWN(미확인)으로 돌려준다
      if (engine.mode === 'down') return err('EGRESS_GUARD_DOWN', v.action === 'list' ? { count: null } : undefined);
      if (engine.mode !== 'native') return v.action === 'list' ? { ok: true, items: [], otherCompartments: 0 } : err('UNSUPPORTED_ON_PLATFORM');
      if (v.action === 'list') return vaultView(await call('sync', { op: 'vault-list', ...vaultReq(a) }));
      if (!v.targetId) return err('INVALID_ARGUMENT');
      const w = seqOf(a);
      if (v.action === 'quarantine') {
        const f = findings.get(v.targetId);
        if (!f || f.member !== a.memberHash || f.compartment !== a.compartmentId || !f.path) return err('FINDING_NOT_FOUND');
        if (!(await confirm({ kind: 'quarantine', name: f.name }))) return err('CANCELLED');
        let stale = recheck(g, a, w);
        if (stale) return stale;
        let r = await quarantineFile(a, f);
        if (r.error === 'HARD_LINK_WARNING') {
          if (!(await confirm({ kind: 'hard-link', message: COPY.hardLink, name: f.name }))) return err('CANCELLED');
          stale = recheck(g, a, w);
          if (stale) return stale;
          r = await quarantineFile(a, f, { ackHardLink: true });
        }
        if (r.ok) { f.status = 'ok'; f.dismissed = true; }
        return r.ok ? { ok: true, id: r.id } : r;
      }
      if (v.action === 'restore') {
        let targetDir;
        if (v.pickId) { const p = takePick(v.pickId, 'dir', a); if (!p) return err('PICK_EXPIRED'); targetDir = p.path; }
        if (!(await confirm({ kind: 'restore', id: v.targetId }))) return err('CANCELLED');
        const stale = recheck(g, a, w);
        if (stale) return stale;
        const r = await call('scan', { op: 'restore', ...vaultReq(a), id: v.targetId, conflictMode: v.conflictMode, targetDir });
        if (r.error === 'TIMEOUT') return unconfirmed(a, x => x.id === v.targetId, v.targetId);
        return r.ok ? { ok: true, name: path.basename(r.restoredTo), renamed: r.renamed } : r;
      }
      if (!(await confirm({ kind: 'delete', id: v.targetId }))) return err('CANCELLED');
      const stale = recheck(g, a, w);
      if (stale) return stale;
      return call('sync', { op: 'vault-delete', ...vaultReq(a), id: v.targetId });
    },

    'synk:shield-config-and-bundles': async (args, a, g) => {
      const v = only(args, {
        action: oneOf('set-config', 'update-bundles', 'wipe-data', 'dismiss-finding'),
        config: isObj, bundleIds: x => Array.isArray(x) && x.length >= 1 && x.length <= 2 && x.every(oneOf('yara-core', 'osv-index')), wipeScope: oneOf('compartment', 'member'), findingId: itemId,
      });
      if (!v || !v.action) return err('INVALID_ARGUMENT');
      if (v.action === 'dismiss-finding') {
        const f = v.findingId && findings.get(v.findingId);
        if (f && f.member === a.memberHash && f.compartment === a.compartmentId) { f.dismissed = true; return { ok: true }; }
        return v.findingId && dismissHostItem(a, v.findingId) ? { ok: true } : err('FINDING_NOT_FOUND');
      }
      if (v.action === 'update-bundles') {
        if (typeof updater?.update !== 'function') return err('UPDATE_UNAVAILABLE');
        const r = await updater.update(v.bundleIds || ['yara-core', 'osv-index']);
        if (r?.ok) await syncRulesBundle();
        return r || err('UPDATE_UNAVAILABLE');
      }
      if (v.action === 'wipe-data') {
        const scope = v.wipeScope || 'compartment';
        const w = seqOf(a);
        const count = countSynkq(path.join(shieldRoot, 'quarantine', `m-${a.memberHash}`, ...(scope === 'compartment' ? [a.compartmentId] : [])));
        if (!(await confirm({ kind: 'wipe', scope, quarantined: count }))) return err('CANCELLED');
        const stale = recheck(g, a, w);
        if (stale) return stale;
        // 잠금 대기가 끝난 뒤 지우기 직전에 세대 · 계정을 다시 본다
        const still = () => g === generation && sameAccount(account(), a);
        return wipeScoped(a.memberHash, scope === 'member' ? null : a.compartmentId, { revalidate: still, confirmedCount: count });
      }
      const c = only(v.config, {
        downloadGuard: bool, clipboardGuard: bool, shortcut: oneOf('Ctrl+Alt+Shift+V'), watchedDirPickId: idStr, watchedDirRemoveId: idStr,
        mcpServerDlp: x => isObj(x) && typeof x.serverKey === 'string' && HEX64.test(x.serverKey) && ['alert', 'block'].includes(x.mode) && Object.keys(x).length === 2,
      });
      if (!c) return err('INVALID_ARGUMENT');
      await ensure();
      const w = seqOf(a);
      return serial(`${a.memberHash}/${a.compartmentId}`, async () => {
        // 줄 대기 동안 계정 · 칸이 바뀌었으면 들어오자마자 멈춘다
        const entryStale = recheck(g, a, w);
        if (entryStale) return entryStale;
        // 이 회원 · 칸의 앞선 설정 변경은 모두 끝났으니 최신 설정을 읽어 병합한다(손상된 설정은 기본값으로 덮어쓰지 않는다: 원본 보존 + 오류).
        // 거절될 수 있는 검사는 PC 공용 정책을 바꾸기 전에 모두 마친다(폴더는 거절됐는데 공용 정책만 바뀌는 일이 없게)
        let cfg;
        try { cfg = readConfig(a); } catch (e) { return err(e?.code || 'CONFIG_UNREADABLE'); }
        if (c.clipboardGuard === true && (platform !== 'win32' || engine.mode !== 'native')) return err('UNSUPPORTED_ON_PLATFORM');
        const dirs = cfg.watchedDirs.slice();
        let pick = null;
        if (c.watchedDirPickId) {
          pick = takePick(c.watchedDirPickId, 'dir', a);
          if (!pick) return err('PICK_EXPIRED');
          // 원격 · UNC 경로 거부, 같은 경로 중복 거부, 8개 상한은 조용히 자르지 않고 LIMIT_EXCEEDED
          if (isRemotePath(pick.path)) return err('UNSAFE_PATH');
          if (dirs.some(x => samePath(x.path, pick.path))) return err('ALREADY_WATCHED');
          if (dirs.length >= MAX_WATCHED_DIRS) return err('LIMIT_EXCEEDED', { limit: MAX_WATCHED_DIRS });
          dirs.push({ id: opaque('w'), name: path.basename(pick.path), path: pick.path });
        }
        if (c.mcpServerDlp) {
          if (!(await confirm({ kind: 'mcp-dlp', message: COPY.osShared }))) {
            // 사용자가 그만두면 아직 쓰지 않은 폴더 선택은 남은 시간 동안 다시 쓸 수 있다
            if (pick && !recheck(g, a, w)) picks.set(c.watchedDirPickId, pick);
            return err('CANCELLED');
          }
          const stale = recheck(g, a, w);
          if (stale) return stale;
          const r = await call('sync', { op: 'mcp-policy-set', serverKey: c.mcpServerDlp.serverKey, mode: c.mcpServerDlp.mode, stateDir: mcpState });
          if (!r.ok) return r;
        }
        cfg.watchedDirs = c.watchedDirRemoveId ? dirs.filter(x => x.id !== c.watchedDirRemoveId) : dirs;
        if (c.downloadGuard !== undefined) cfg.downloadGuard = c.downloadGuard;
        if (c.shortcut) cfg.shortcut = c.shortcut;
        if (c.clipboardGuard === false) {
          // 전환된 다른 계정의 가드를 잘못 끄지 않도록 끄기 직전에 다시 확인한다
          const preStop = recheck(g, a, w);
          if (preStop) return preStop;
          // 감시 해제 실패는 숨기지 않고 돌려준다(설정은 그대로)
          const r = await stopClipboardGuard();
          if (!r.ok) return r;
          runtime.clipboardGuard = { on: false, error: null };
          cfg.clipboardGuard = false;
        }
        if (c.clipboardGuard === true) cfg.clipboardGuard = true;
        const stale = recheck(g, a, w);
        if (stale) return stale;
        writeConfig(a, cfg); // 쓰기 직전 계정 재확인(바뀌었으면 AUTH_CHANGED를 던진다)
        if (c.clipboardGuard === true) {
          const r = await call('sync', { op: 'clipboard-guard', on: true, member: a.memberHash, compartment: a.compartmentId });
          if (!r.ok || !sameAccount(account(), a)) {
            if (sameAccount(account(), a)) { cfg.clipboardGuard = false; writeConfig(a, cfg); }
            runtime.clipboardGuard = { on: false, error: r.error || 'AUTH_CHANGED' };
            return r.ok ? err('AUTH_CHANGED') : r;
          }
          setClipboardPolling(true);
          runtime.clipboardGuard = { on: true, error: null };
        }
        syncWatchers(a, cfg);
        runtime.watchers = watchers.size;
        return { ok: true };
      });
    },
  };

  const auxHandlers = {
    'synk:shield-open-windows-security': async args => {
      if (!only(args, {})) return err('INVALID_ARGUMENT');
      if (platform !== 'win32' || typeof openExternal !== 'function') return err('UNSUPPORTED_ON_PLATFORM');
      try { await openExternal(WINDOWS_SECURITY_URL); return { ok: true }; } catch { return err('UNSUPPORTED_ON_PLATFORM'); }
    },
  };

  // ───── 다운로드 폴더 감시(쓰기 완료 판정 500ms + 백오프는 네이티브) ─────
  function syncWatchers(a, cfg) {
    const list = cfg.downloadGuard && Array.isArray(cfg.watchedDirs) ? cfg.watchedDirs : [];
    // 원격 · UNC 경로(예전 설정에 남은 것 포함)는 watch 전에 건너뛴다
    const want = new Map(list.filter(w => isObj(w) && typeof w.id === 'string' && !isRemotePath(w.path)).slice(0, MAX_WATCHED_DIRS).map(w => [w.id, w]));
    for (const [id, w] of watchers) if (!want.has(id)) { try { w.close(); } catch { /* 이미 닫힘 */ } watchers.delete(id); }
    for (const [id, w] of want) {
      if (watchers.has(id)) continue;
      try {
        // 감시 하나의 묶음: 닫으면 예약된 확인 타이머와 진행 중 검사까지 함께 멈춘다(끈 폴더의 검사가 뒤늦게 돌거나 알리지 않게)
        const timers = new Map();
        const scanning = new Set();
        const entry = {
          live: true, handle: null,
          close() {
            entry.live = false;
            for (const t of timers.values()) clearTimeout(t);
            timers.clear();
            for (const scanId of scanning) call('sync', { op: 'scan-cancel', scanId });
            scanning.clear();
            entry.handle?.close?.();
          },
        };
        const g = generation, ws = seqOf(a);
        const live = () => entry.live && genOk(g, a, ws);
        entry.handle = watch(w.path, { persistent: false }, (_ev, name) => {
          if (!name || /\.(crdownload|part|tmp|opdownload|partial|download)$/i.test(name) || /^\.synk-restore-.*\.tmp$/i.test(name)) return;
          if (!live()) return;
          const full = path.join(w.path, name);
          clearTimeout(timers.get(full));
          timers.set(full, setTimeout(() => { timers.delete(full); stableThenScan(a, full, live, scanning).catch(() => {}); }, 500));
        });
        // 폴더 삭제 · 권한 변경 등 감시 오류가 잡히지 않은 예외로 메인 프로세스를 죽이지 않게 한다: 안전하게 닫고 목록에서 뺀다
        entry.handle?.on?.('error', () => {
          try { entry.close(); } catch { /* 이미 닫힘 */ }
          if (watchers.get(id) === entry) watchers.delete(id);
          runtime.watchers = watchers.size;
        });
        watchers.set(id, entry);
      } catch { /* 폴더가 없으면 건너뜀 */ }
    }
  }
  async function stableThenScan(a, full, live, scanning) {
    let st1;
    try { st1 = fs.statSync(full); } catch { return; }
    await new Promise(r => setTimeout(r, 500));
    let st2;
    try { st2 = fs.statSync(full); } catch { return; }
    if (st1.size !== st2.size || st1.mtimeMs !== st2.mtimeMs || !st2.isFile()) return;
    if (!live()) return;
    await syncRulesBundle();
    if (!live()) return;
    const scanId = opaque('s');
    scanning.add(scanId);
    const r = await call('scan', { op: 'scan-path', path: full, scanId }).finally(() => scanning.delete(scanId));
    const it = r.items?.[0];
    if (!it || !live()) return;
    const ex = await call('sync', { op: 'exclusion-take', path: full, fileId: it.fileId || '', sha256: it.identity?.fullSha256 || '' });
    if (ex.excluded || it.status === 'ok' || !live()) return;
    const f = addFinding(a, { tab: 'pc', status: it.status, code: it.code, kindKey: it.status === 'danger' ? 'threat' : '', name: it.name, path: it.path, identity: it.identity, rules: (it.rules || []).map(x => x.rule), rule: it.rules?.[0]?.rule || null });
    send('synk:shield-alert', { type: 'download', finding: findingView(f) });
  }
  function setClipboardPolling(on) {
    clearInterval(clipboardTimer);
    clipboardTimer = null;
    if (!on) return;
    clipboardTimer = setInterval(async () => {
      const r = await call('sync', { op: 'clipboard-poll' });
      for (const ev of r.events || []) send('synk:shield-alert', { type: ev.type, count: ev.count ?? null, pasted: ev.pasted ?? null, notice: ev.notice ?? null, error: ev.error ?? null, restored: ev.restored ?? null, unknown: ev.unknown ?? null });
    }, 1000);
    clipboardTimer.unref?.();
  }
  function trayLabel() {
    const a = account();
    if (!a || engine.mode !== 'native') return COPY.trayOff;
    return COPY.trayOn;
  }

  /* accountCall: 로그인 회원 전용 + 계정 열쇠 + 세대 */
  function accountCall(h) {
    return async (_event, args) => {
      const a = account();
      if (!a) return err('LOGIN_REQUIRED');
      const g = generation;
      try {
        const out = await h(args, a, g);
        if (g !== generation) return err('AUTH_CHANGED');
        return out;
      } catch (e) {
        return err(e?.code || 'INTERNAL', packaged === true ? undefined : { detail: String(e?.message || e) });
      }
    };
  }

  const allHandlers = {
    ...Object.fromEntries(REQUEST_CHANNELS.map(c => [c, accountCall(handlers[c])])),
    ...Object.fromEntries(AUX_CHANNELS.map(c => [c, accountCall(auxHandlers[c])])),
  };

  const bridge = {
    channels: REQUEST_CHANNELS,
    alerts: ALERT_CHANNELS,
    aux: AUX_CHANNELS,
    copy: COPY,
    engineInfo: async () => { await ensure(); return { mode: engine.mode, reason: engine.reason || null, tray: trayLabel() }; },
    handlers: allHandlers,
    /* 10개 요청 채널 + 보조 채널을 등록하고 등록한 요청 채널(10개)을 돌려준다 */
    register() {
      if (!ipcMain?.handle) throw new Error('ipcMain required');
      for (const c of REQUEST_CHANNELS) ipcMain.handle(c, allHandlers[c]);
      for (const c of AUX_CHANNELS) ipcMain.handle(c, allHandlers[c]);
      return REQUEST_CHANNELS.slice();
    },
    waitScans: () => Promise.all([...scans.values()]),
    /* 시험 · 진단용 읽기 전용(엔진 풀 크기, 실행 상태) */
    diagnostics: {
      pools: () => call('sync', { op: 'pii-pools' }),
      runtime: () => ({ watchers: watchers.size, clipboardPolling: clipboardTimer !== null, clipboardGuard: { ...runtime.clipboardGuard }, findings: findings.size, picks: picks.size }),
    },
    provides: {
      piiEngine: {
        /* 게이트웨이: 메인 안에서 직접 부른다(렌더러 경유 0). 오류 · 시간 초과는 EGRESS_GUARD_DOWN으로 던진다 */
        async mask(input, { mode = 'gateway', handle } = {}) {
          if (!['gateway', 'strict'].includes(mode)) throw coded('INVALID_ARGUMENT');
          const req = { op: 'pii-mask', mode, ...(Array.isArray(input) ? { segments: input } : { text: String(input ?? '') }), ...(handle ? { handle } : {}) };
          const r = await call('pii', req);
          if (!r.ok) throw Object.assign(new Error(r.error), { code: r.error === 'UNKNOWN_HANDLE' ? 'EGRESS_UNMASK_FAILED' : 'EGRESS_GUARD_DOWN' });
          const extra = r.callId ? { callId: r.callId } : {};
          return Array.isArray(input) ? { segments: r.segments, handle: r.handle, found: r.found, ...extra } : { masked: r.masked, handle: r.handle, found: r.found, ...extra };
        },
        async unmask(handle, input, { mode = 'gateway', segment, callId } = {}) {
          if (!['gateway', 'strict'].includes(mode)) throw coded('INVALID_ARGUMENT');
          const r = await call('pii', { op: 'pii-unmask', mode, handle, ...(Array.isArray(input) ? { segments: input } : { text: String(input ?? '') }), ...(Number.isInteger(segment) ? { segment } : {}), ...(typeof callId === 'string' ? { callId } : {}) });
          if (!r.ok) throw Object.assign(new Error(r.error), { code: r.error === 'EGRESS_GUARD_DOWN' ? 'EGRESS_GUARD_DOWN' : 'EGRESS_UNMASK_FAILED' });
          return { ok: true, ...(Array.isArray(input) ? { segments: r.segments } : { text: r.text }), restoredCount: r.restoredCount, unknownCount: r.unknownCount, fallbackSegments: r.fallbackSegments };
        },
        async clear(handle) { return call('sync', { op: 'pii-clear', handle: String(handle || '') }); },
      },
      /* 배열이 아니면 INVALID_ARGUMENT, 500개를 넘으면 일부만 검사해 안전처럼 보이지 않게 TOO_MANY_URLS로 닫힌 실패한다 */
      async checkUrls(urls) {
        if (!Array.isArray(urls)) return err('INVALID_ARGUMENT');
        if (urls.length > MAX_URLS) return err('TOO_MANY_URLS', { limit: MAX_URLS, count: urls.length });
        if (!urls.every(u => typeof u === 'string')) return err('INVALID_ARGUMENT');
        return call('sync', { op: 'check-urls', urls });
      },
    },
    lifecycle: {
      /* AUTH_CHANGED · 로그아웃: 진행 중 스캔 · 대기 중 승인 무효화, 두 풀 모두 소거, 렌더러 상태 초기화 알림, 새 계정 설정으로 감시 재기동 */
      async accountChanged() {
        generation++;
        picks.clear();
        findings.clear();
        dismissedHostIds.clear();
        for (const j of jobs.values()) j.cancelled = true;
        lastHost = null;
        closeWatchers();
        await stopClipboardGuard().catch(() => {});
        runtime = { watchers: 0, clipboardGuard: { on: false, error: null } };
        const r = await call('sync', { op: 'pii-clear', scope: 'all' });
        send('synk:shield-alert', { type: 'auth-changed', code: 'AUTH_CHANGED', message: COPY.authChanged, tray: trayLabel() });
        const a = account();
        if (a) await applyRuntime(a);
        return r;
      },
      async wipeVolatile() {
        picks.clear();
        return call('sync', { op: 'pii-clear', scope: 'all' });
      },
      async wipeMember(memberHash) { return wipeScoped(memberHash, null); },
      async wipeCompartment(memberHash, compartmentId) {
        if (typeof compartmentId !== 'string' || !ID.test(compartmentId)) throw coded('INVALID_ARGUMENT');
        return wipeScoped(memberHash, compartmentId);
      },
      async quit() { setClipboardPolling(false); closeWatchers(); return call('sync', { op: 'pii-clear', scope: 'all' }); },
      /* 앱 시작: 금고 회수 + 현재 계정 설정대로 폴더 감시 · 클립보드 가드 기동 */
      async eager() {
        await ensure();
        let recovered = null;
        if (engine.mode === 'native') { recovered = await call('sync', { op: 'vault-recover', vaultRoot: shieldRoot }); await syncRulesBundle(); }
        const a = account();
        const rt = a ? await applyRuntime(a) : runtime;
        return { mode: engine.mode, recovered, runtime: { watchers: rt.watchers, clipboardGuard: { ...rt.clipboardGuard } } };
      },
    },
  };
  return bridge;
}

module.exports = {
  REQUEST_CHANNELS, ALERT_CHANNELS, AUX_CHANNELS, COPY, WINDOWS_SECURITY_URL,
  createShieldBridge, selectEngine, verifyAndLoadNative, wipeData, withQuarantineLock, liveOps, resolvePaths,
  wrapEntry, unwrapEntry, isOwnedWrap, editMcpConfig, cliIntact, defaultMcpConfigs, only,
};
