'use strict';

const {
  EXIT, LoopExit, samePath, hashOrNull, BRIDGE_CS, BRIDGE_PS1, BRIDGE_OPS, BRIDGE_LOWIL,
  BRIDGE_PS_HEAD, BRIDGE_PS_ROSLYN,
} = require('./sanctuary.cjs');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

/**
 * GA2·CA1: 브리지 셸은 PowerShell 7 이상(pwsh)만 찾는다. 디스크 출력을 다시 읽는 5.1(powershell.exe)로는 내려가지 않는다.
 * 찾은 셸과 「정말 없음」(실행 파일이 없거나 판이 7 미만)만 프로세스가 끝날 때까지 기억한다.
 * 시간 초과나 그 밖의 일시적 실패는 기억하지 않고 던져, 다음 호출이 다시 찾는다. 12-16 바쁜 PC에서 탐지가 20초 한도를 한 번
 * 넘기자 그 결과를 「없음」으로 기억해 JS 쪽 WAL 시험 8건이 연달아 깨졌다.
 * @param {typeof spawnSync} [spawn] 시험이 탐지를 흉내 낼 때만 바꾼다.
 * @returns {() => ({exe: string, major: string} | false)}
 */
function createPowerShellFinder(spawn = spawnSync) {
  let found = null;
  return function findPowerShell() {
    if (found !== null) return found;
    const exe = 'pwsh';
    const r = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    if (r.error?.code === 'ENOENT') return (found = false);
    // spawn 오류가 붙은 결과는 종료 코드와 출력이 멀쩡해 보여도 믿지 않는다. 자식은 끝났는데 손자 프로세스가 출력 파이프를
    // 붙든 채 한도를 넘기면 Node는 종료 코드 0, 찍힌 출력, ETIMEDOUT을 함께 돌려준다.
    const major = String(r.stdout ?? '').trim();
    if (!r.error && r.status === 0 && /^\d+$/.test(major)) return (found = Number(major) >= 7 ? { exe, major } : false);
    const why = r.error?.code || (r.signal ? `signal ${r.signal}` : `status ${r.status}`);
    throw new Error(`Win32 브리지의 PowerShell 7 탐지가 끝나지 않았다(${why}), 기억하지 않고 다음 호출에서 다시 찾는다: ${String(r.stderr ?? '').trim().slice(0, 300)}`);
  };
}
const findPowerShell = createPowerShellFinder();

// Different Windows accounts may share TEMP, but the bridge cache has an owner-only DACL.
const DEFAULT_BRIDGE_ROOT = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'synk-wal-bridge');
const trustedDllHashes = new Map();
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const psLiteral = (s) => `'${String(s).replace(/'/g, "''")}'`;
const encodePs = (script) => Buffer.from(script, 'utf16le').toString('base64');
/** GA4: 브리지 소스(BRIDGE_CS)에서 기대 구조 — 형식 이름 · P/Invoke(dll!함수) · SynkWalBridge 공개 정적 메서드. */
function bridgeSpec(src = BRIDGE_CS) {
  const consts = Object.fromEntries([...src.matchAll(/\b(\w+)\s*=\s*"([\w.]+\.dll)"/g)].map((m) => [m[1], m[2]]));
  const uniq = (xs) => [...new Set(xs)].sort();
  return {
    types: uniq([...src.matchAll(/\b(?:class|struct)\s+(\w+)/g)].map((m) => m[1])),
    pinvoke: uniq([...src.matchAll(/\[DllImport\((?:"([\w.]+)"|(\w+))[^\]]*\)\]\s*(?:(?:public|private|internal)\s+)?static\s+extern\s+[\w.[\]]+\s+(\w+)\s*\(/g)].map((m) => `${String(m[1] || consts[m[2]]).toLowerCase()}!${m[3]}`)),
    public: uniq([...src.matchAll(/\bpublic\s+static\s+(?!extern\b|class\b)[\w.[\]]+\s+(\w+)\s*\(/g)].map((m) => m[1])),
  };
}
/** CA2: Roslyn(C# 11+)이 모든 모듈에 합성하는 특성 형식 — 사용자 형식 대조에서 뺀다(IL 지문에는 그대로 들어간다). */
const COMPILER_SYNTH_TYPES = ['Microsoft.CodeAnalysis.EmbeddedAttribute', 'System.Runtime.CompilerServices.RefSafetyRulesAttribute'];
/** GA4: 컴파일된 어셈블리의 반사 목록이 BRIDGE_CS의 기대 구조와 정확히 같은가(컴파일러가 만든 <…> 형식은 뺀다). */
function bridgeManifestOk(man, spec = bridgeSpec()) {
  if (!man || !/^[0-9a-f]{64}$/.test(String(man.il || ''))) return false;
  const norm = (xs, k) => [...new Set([].concat(xs ?? []).filter((x) => typeof x === 'string' && !x.includes('<') && !(k === 'types' && COMPILER_SYNTH_TYPES.includes(x))).map((x) => x.split('+').pop()).map((x) => (k === 'pinvoke' ? x.replace(/^[^!]*/, (d) => d.toLowerCase()) : x)))].sort();
  return ['types', 'pinvoke', 'public'].every((k) => JSON.stringify(norm(man[k], k)) === JSON.stringify(spec[k]));
}

/**
 * GA4·GA2·CA1: 브리지 DLL 바이트를 얻는다. PowerShell 7 이상의 Roslyn으로 MemoryStream에 바로 Emit해 디스크에 한 바이트도 쓰지 않는다.
 * 같은 SID가 쓸 수 있는 디스크 출력을 다시 읽는 5.1 경로는 없다 — 7 미만이면 브리지를 쓰지 않고 멈춘다.
 * @returns {{sha:string, bytes:Buffer, mode:'memory', manifest:object}}
 */
function compileBridgeBytes(shell, top = DEFAULT_BRIDGE_ROOT) {
  const run = (body, extraEnv = {}) => {
    const r = spawnSync(shell.exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(`${BRIDGE_PS_HEAD}\n${body}`)], { encoding: 'utf8', windowsHide: true, timeout: 180000, maxBuffer: 1 << 26,
      env: { ...process.env, ...extraEnv, SYNK_BRIDGE_CS_SHA: sha256(BRIDGE_CS), SYNK_BRIDGE_CS_B64: Buffer.from(BRIDGE_CS, 'utf8').toString('base64') } });
    const m = r.status === 0 && /^([0-9a-f]{64}):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+)\s*$/.exec(String(r.stdout));
    const bytes = m ? Buffer.from(m[2], 'base64') : null;
    let manifest = null; try { manifest = m ? JSON.parse(Buffer.from(m[3], 'base64').toString('utf8')) : null; } catch { manifest = null; }
    if (!m || sha256(bytes) !== m[1]) throw new Error(`Win32 브리지 컴파일 실패(${r.status}): ${String(r.stderr || r.stdout).trim().slice(0, 800)}`);
    if (!bridgeManifestOk(manifest)) throw new Error(`Win32 브리지 구조가 소스와 다르다: ${JSON.stringify(manifest).slice(0, 800)}`);
    return { sha: m[1], bytes, manifest };
  };
  if (!(Number(shell.major) >= 7)) throw new Error('Win32 bridge requires PowerShell 7+ in-memory Roslyn compilation');
  return { ...run(BRIDGE_PS_ROSLYN), mode: 'memory' };
}
function ensureBridge(top = DEFAULT_BRIDGE_ROOT) {
  const shell = findPowerShell();
  if (!shell) throw new Error('Win32 bridge requires PowerShell 7+ in-memory Roslyn compilation');
  // 칸 이름에 컴파일 방법도 넣는다. 예전에는 컴파일마다 DLL 바이트가 달라 한 칸에 2,200개 넘게 쌓였고, 권한을 잠글 때마다 icacls가 모두 훑었다(12-19).
  // 이제 같은 소스와 방법은 늘 같은 DLL이라(WithDeterministic) 새 칸에는 하나만 남는다. 맨 위 폴더 이름은 바꾸지 않는다. 스토어 앱(Claude 앱) 안에서
  // AppData 바로 밑에 새로 만든 폴더는 앱 전용 자리로 돌려져, 아래 링크 검사에 걸린다.
  const cacheDir = path.join(top, `${sha256(`${BRIDGE_CS}\0${BRIDGE_PS_ROSLYN}`).slice(0, 16)}-${shell.exe.replace(/\W/g, '')}${shell.major}`);
  fs.mkdirSync(cacheDir, { recursive: true });
  for (const d of [top, cacheDir]) {
    if (fs.lstatSync(d).isSymbolicLink() || !samePath(fs.realpathSync.native(d), d)) throw new Error(`Win32 브리지 캐시 폴더가 링크다: ${d}`);
    const dacl = protectRunDir(d, 'win32');
    if (dacl.status !== 'ok') throw new Error(`Win32 브리지 캐시 폴더 DACL 실패: ${JSON.stringify(dacl)}`);
  }
  if (!trustedDllHashes.has(cacheDir)) {
    trustedDllHashes.set(cacheDir, compileBridgeBytes(shell, top)); // GA4
  }
  const trusted = trustedDllHashes.get(cacheDir);
  const dll = path.join(cacheDir, `bridge-${trusted.sha.slice(0, 16)}.dll`); // 내용 주소 이름 — 소스나 컴파일러가 다른 빌드와 겹쳐 쓰지 않는다
  if (hashOrNull(dll) !== trusted.sha) { // 디스크 사본이 다르면 메모리 신뢰본으로 원자 교체한다(로드는 PowerShell이 읽은 바이트 해시를 다시 맞춘 뒤 메모리에서)
    const t = `${dll}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    // 이름이 같으니 다른 프로세스가 먼저 놓은 DLL을 PowerShell이 읽는 동안에는 Windows가 덮어쓰기를 거절한다. 놓인 파일이 신뢰본과 같으면 그대로 쓴다. 쓰다 실패한 임시 파일도 남기지 않는다.
    try { fs.writeFileSync(t, trusted.bytes, { flag: 'wx' }); fs.renameSync(t, dll); } catch (e) { fs.rmSync(t, { force: true }); if (hashOrNull(dll) !== trusted.sha) throw e; }
  }
  const head = (vars, body) => encodePs(`$dll = ${psLiteral(dll)}; $dllHash = ${psLiteral(trusted.sha)}; ${vars}\n${BRIDGE_PS1}\n${body}`);
  return { shell, head, lowil: JSON.stringify({ exe: shell.exe, args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', head('', BRIDGE_LOWIL)] }) };
}
function lowIntegrityHelper(top) {
  if (process.platform !== 'win32') return null;
  try { return ensureBridge(top).lowil; } catch { return null; }
}

function win32Isolate(ops, top = DEFAULT_BRIDGE_ROOT) {
  const { shell, head } = ensureBridge(top);
  const io = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wal-io-'));
  try {
    const inFile = path.join(io, 'in.json');
    const outFile = path.join(io, 'out.json');
    fs.writeFileSync(inFile, JSON.stringify(ops), 'utf8');
    const r = spawnSync(shell.exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', head(`$inFile = ${psLiteral(inFile)}; $outFile = ${psLiteral(outFile)}`, BRIDGE_OPS)], {
      encoding: 'utf8', windowsHide: true, timeout: 120000,
    });
    if (r.status !== 0 || !fs.existsSync(outFile)) throw new Error(`Win32 브리지 실패(${r.status}): ${String(r.stderr || r.stdout).trim().slice(0, 800)}`);
    return JSON.parse(fs.readFileSync(outFile, 'utf8').replace(/^\uFEFF/, ''));
  } finally {
    fs.rmSync(io, { recursive: true, force: true });
  }
}

function hashFd(fd) {
  const h = crypto.createHash('sha256');
  const buf = Buffer.alloc(1 << 16);
  let pos = 0; let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, pos)) > 0) { h.update(buf.subarray(0, n)); pos += n; }
  return h.digest('hex');
}

function posixIsolate(op) {
  let fd;
  try {
    if (!fs.lstatSync(op.path).isFile()) return { status: 'replaced' };
    fd = fs.openSync(op.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  }
  catch (e) { return { status: e.code === 'ELOOP' ? 'replaced' : e.code === 'ENOENT' ? 'enoent' : 'open_failed', error: e.code }; }
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    if (!st.isFile()) return { status: 'replaced' };
    const hash = hashFd(fd);
    const fileId = `${st.dev}:${st.ino}`;
    if (op.expectHash && op.expectHash !== hash) return { status: 'hash_mismatch', hash, fileId };
    if (op.daclTo) {
      const own = fs.statSync(op.daclTo, { bigint: true });
      if (own.uid !== st.uid || own.gid !== st.gid) {
        try { fs.chownSync(op.daclTo, Number(st.uid), Number(st.gid)); } catch { }
        const now = fs.statSync(op.daclTo, { bigint: true });
        if (now.uid !== st.uid || now.gid !== st.gid) return { status: 'owner_or_group_mismatch', hash, fileId };
      }
      const get = spawnSync('getfacl', ['-p', '--skip-base', op.path], { encoding: 'utf8', timeout: 20000 });
      if (get.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
      // GA16: 원본 권한을 따르되 실행 비트는 후보의 것을 쓴다
      const mode = Number.isInteger(op.execBits) ? (Number(st.mode & 0o7777n) & ~0o111) | op.execBits : Number(st.mode & 0o7777n);
      const full = spawnSync('getfacl', ['-p', op.path], { encoding: 'utf8', timeout: 20000 });
      if (full.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
      if (/^(?:user|group|mask|other):/m.test(get.stdout)) {
        const set = spawnSync('setfacl', ['--set-file=-', op.daclTo], { input: full.stdout, encoding: 'utf8', timeout: 20000 });
        if (set.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
        fs.chmodSync(op.daclTo, mode);
      } else {
        // GA9·GA33: 원본이 기본 ACL뿐이어도 WAL 폴더에서 상속된 이름 있는 항목을 지운 뒤 권한을 맞춘다
        const clear = spawnSync('setfacl', ['-b', op.daclTo], { encoding: 'utf8', timeout: 20000 });
        if (clear.status !== 0) return { status: 'acl_preserve_failed', hash, fileId };
        fs.chmodSync(op.daclTo, mode);
      }
      const back = spawnSync('getfacl', ['-p', op.daclTo], { encoding: 'utf8', timeout: 20000 });
      const body = (t) => String(t).split('\n').filter((l) => /^(?:user|group|mask|other|default):/.test(l)).map((l) => (Number.isInteger(op.execBits) ? l.replace(/(^(?:user|group|mask|other)::[r-][w-])[x-]/, '$1?') : l)).join('\n');
      if (back.status !== 0 || body(back.stdout) !== body(full.stdout)) return { status: 'acl_preserve_failed', hash, fileId };
    }
    // GC29: 경로 이름으로 옮기기 직전, 그 경로가 아직 내가 검증한 바로 그 파일(dev:ino)인지 대조한다.
    // 편집기의 원자 저장(새 파일로 바꿔치기)이 사이에 끼었으면 옮기지 않고 충돌로 멈춘다.
    let cur;
    try { cur = fs.lstatSync(op.path, { bigint: true }); } catch (e) { return { status: e.code === 'ENOENT' ? 'enoent' : 'open_failed', error: e.code }; }
    if (!cur.isFile() || `${cur.dev}:${cur.ino}` !== fileId) return { status: 'replaced', hash, fileId, currentId: `${cur.dev}:${cur.ino}` };
    fs.renameSync(op.path, op.dest);
    const moved = fs.lstatSync(op.dest, { bigint: true });
    if (`${moved.dev}:${moved.ino}` !== fileId) {
      // rename 직전의 아주 짧은 틈에 바뀌었다 — 옮긴 것을 제자리로 되돌리고 충돌로 멈춘다
      try { fs.linkSync(op.dest, op.path); fs.unlinkSync(op.dest); } catch { /* 되돌림 실패는 복구 기록이 맡는다 */ }
      return { status: 'replaced', hash, fileId };
    }
    // GE5: 해시를 읽은 뒤 같은 inode에 제자리 저장이 끼었으면 원위치로 되돌리고 충돌로 멈춘다
    if (op.expectHash) {
      const after = hashFd(fd);
      if (after !== op.expectHash) {
        try { fs.linkSync(op.dest, op.path); fs.unlinkSync(op.dest); } catch { /* 되돌림 실패는 복구 기록이 맡는다 */ }
        return { status: 'hash_mismatch', hash: after, fileId };
      }
    }
    return { status: 'ok', hash, fileId, srcProtected: true, srcSddl: '' };
  } finally {
    fs.closeSync(fd);
  }
}

/** 쓰기 배제 핸들로 열어 해시·DACL을 확인·승계하고 같은 핸들로 격리 이동한다. */
function isolateFile({ path: p, dest, expectHash = '', daclTo = '', bridgeCacheRoot, execBits }, platform = process.platform) {
  const op = { op: 'isolate', path: path.resolve(p), dest: path.resolve(dest), expectHash: expectHash || '', daclTo: daclTo ? path.resolve(daclTo) : '' };
  if (platform === 'win32') return win32Isolate([op], bridgeCacheRoot)[0];
  return posixIsolate({ ...op, execBits });
}

/**
 * GC27·GC28: 목적지에 링크한 반입본의 DACL을 목적지 부모 기준 상속 상태로 다시 계산한다(Windows 전용).
 * srcSddl이 있으면 원본의 명시 ACE를 유지하고 결과 ACE 목록이 원본과 같은지 확인한다. 비면 신규 파일(상속만).
 */
function applyInheritedDacl(target, srcSddl = '', platform = process.platform, expectFileId = '', bridgeCacheRoot = undefined) {
  if (platform !== 'win32') return { status: 'ok' };
  return win32Isolate([{ op: 'inherit', path: path.resolve(target), sddl: srcSddl || '', expectFileId: expectFileId || '' }], bridgeCacheRoot)[0];
}

/**
 * GA58: Windows에서 run 폴더를 현재 사용자 단독 접근(상속 끊음, 하위 상속 OI/CI)으로 잠근다.
 * 원본의 읽기 제한 파일이 공유 임시 폴더 기본 권한으로 넓게 노출되지 않게 한다. 실패해도 루프는 계속 돈다.
 */
let ownerSidCache = null;
/** PATH의 다른 whoami(Git Bash coreutils 등)를 피하려고 System32 실행 파일을 절대 경로로 부른다. */
function sys32(exe) { return path.join(process.env.SystemRoot || process.env.windir || 'C:/Windows', 'System32', exe); }
function currentUserSid() {
  if (ownerSidCache) return ownerSidCache;
  const r = spawnSync(sys32('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  const m = r.status === 0 && String(r.stdout).match(/"(S-1-[0-9-]+)"/);
  ownerSidCache = m ? m[1] : null;
  return ownerSidCache;
}
const SDDL_ALIAS = { SY: 'S-1-5-18', LS: 'S-1-5-19', NS: 'S-1-5-20', BA: 'S-1-5-32-544', BU: 'S-1-5-32-545', BG: 'S-1-5-32-546', PU: 'S-1-5-32-547', AU: 'S-1-5-11', WD: 'S-1-1-0', IU: 'S-1-5-4', AN: 'S-1-5-7', CO: 'S-1-3-0', CG: 'S-1-3-1', OW: 'S-1-3-4', NU: 'S-1-5-2', SU: 'S-1-5-6', RC: 'S-1-5-12', AC: 'S-1-15-2-1' };
const aceSid = (s, sid) => (s === 'LA' ? (/^S-1-5-21-\d+-\d+-\d+-500$/i.test(sid) ? sid : 'LA') : SDDL_ALIAS[s] || s).toUpperCase();
function daclOnlyOwner(sddl, sid) {
  const m = String(sddl).match(/^D:([A-Z]*)((?:\([^()]+\))+)\s*$/m);
  const aces = m ? [...m[2].matchAll(/\(([^()]+)\)/g)].map((x) => x[1].split(';')) : [];
  const foreign = aces.filter((p) => p[0] !== 'A' || aceSid(String(p[5]), sid) !== sid.toUpperCase()).map((p) => String(p[5]));
  return { ok: !!m && m[1].includes('P') && aces.length > 0 && !foreign.length, foreign };
}
function protectRunDir(dir, platform = process.platform) {
  if (platform !== 'win32') return { status: 'skipped' };
  try {
    const sid = currentUserSid();
    if (!sid) return { status: 'no_sid' };
    const icacls = (...args) => spawnSync(sys32('icacls.exe'), args, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    const r = icacls(dir, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`);
    if (r.status !== 0) return { status: 'icacls_failed', error: String(r.stderr || r.stdout || (r.error && r.error.message) || '').trim().slice(0, 300) };
    const io = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-acl-'));
    const save = path.join(io, 'acl.txt');
    const saved = () => (icacls(dir, '/save', save).status === 0 ? fs.readFileSync(save).toString('utf16le').split(/\r?\n/).find((l) => l.startsWith('D:')) || '' : '');
    try {
      for (const s of new Set(daclOnlyOwner(saved(), sid).foreign)) if (/^S-1-|^[A-Z]{2}$/.test(s) && aceSid(s, sid).startsWith('S-1-')) icacls(dir, '/remove', `*${aceSid(s, sid)}`);
      const sddl = saved();
      if (!daclOnlyOwner(sddl, sid).ok) return { status: 'foreign_ace', sid, sddl: sddl.trim().slice(0, 300) };
    } finally { fs.rmSync(io, { recursive: true, force: true }); }
    return { status: 'ok', sid };
  } catch (e) { return { status: 'error', error: e.message }; }
}

function labelLowIntegrity(dir, level = '(OI)(CI)L') {
  if (process.platform !== 'win32') return;
  const r = spawnSync(sys32('icacls.exe'), [dir, '/setintegritylevel', level], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (r.status !== 0) throw new LoopExit(EXIT.SCOPE, 'low_il_label_failed', { dir, error: String(r.stderr || r.stdout).trim().slice(0, 300) });
}

module.exports = {
  createPowerShellFinder, findPowerShell, DEFAULT_BRIDGE_ROOT, bridgeSpec, bridgeManifestOk,
  compileBridgeBytes, ensureBridge, win32Isolate, lowIntegrityHelper, posixIsolate, isolateFile,
  applyInheritedDacl, currentUserSid, daclOnlyOwner, protectRunDir, labelLowIntegrity,
};
