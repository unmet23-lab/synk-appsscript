'use strict';

const {
  EXIT, LoopExit, LOOP_DIR, isSafeRel, isSanctuaryPath, sanctuaryMatch, samePath,
  hashOrNull, sha256File, fileIdOf, assertNoLinkedAncestors, newRunId, RUN_ID_RE, BRIDGE_CS,
  BRIDGE_PS1, BRIDGE_OPS, BRIDGE_LOWIL, BRIDGE_PS_HEAD, BRIDGE_PS_ROSLYN, diskRel,
} = require('./sanctuary.cjs');

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { runNativeCommandSync } = require('../lib/cortex-native-bridge.cjs');

let bridgeShell = null;
function findPowerShell() {
  if (bridgeShell !== null) return bridgeShell;
  for (const exe of ['pwsh']) { // GA2·CA1: 디스크 출력을 다시 읽는 5.1(powershell.exe)로는 내려가지 않는다 — PowerShell 7 이상만
    const r = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    if (r.status === 0 && Number(String(r.stdout).trim()) >= 7) { bridgeShell = { exe, major: String(r.stdout).trim() }; return bridgeShell; }
  }
  bridgeShell = false;
  return bridgeShell;
}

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
  const cacheDir = path.join(top, `${sha256(BRIDGE_CS).slice(0, 16)}-${shell.exe.replace(/\W/g, '')}${shell.major}`);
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
  const dll = path.join(cacheDir, `bridge-${trusted.sha.slice(0, 16)}.dll`); // 내용 주소 이름 — 같은 캐시를 쓰는 다른 프로세스의 빌드와 겹쳐 쓰지 않는다
  if (hashOrNull(dll) !== trusted.sha) { // 디스크 사본이 다르면 메모리 신뢰본으로 원자 교체한다(로드는 PowerShell이 읽은 바이트 해시를 다시 맞춘 뒤 메모리에서)
    const t = `${dll}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(t, trusted.bytes, { flag: 'wx' }); fs.renameSync(t, dll);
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
  try { fd = fs.openSync(op.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW); }
  catch (e) { return { status: e.code === 'ELOOP' ? 'replaced' : e.code === 'ENOENT' ? 'enoent' : 'open_failed', error: e.code }; }
  try {
    const st = fs.fstatSync(fd, { bigint: true });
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

// ───────────────────────── WAL 반입 ─────────────────────────

/** GB8: 디렉터리 fsync 미지원만 넘기고 실제 동기화 실패는 던진다. */
function fsyncDir(dir) {
  if (process.platform === 'win32') return;
  const unsupported = (e) => ['EINVAL', 'EBADF', 'EISDIR', 'EPERM'].includes(e.code);
  let fd;
  try { fd = fs.openSync(dir, 'r'); } catch (e) { if (unsupported(e)) return; throw e; }
  try { fs.fsyncSync(fd); } catch (e) { if (!unsupported(e)) throw e; } finally { fs.closeSync(fd); }
}

const WAL_SCHEMA = 'synk-cortex-wal/v1';
const STEPS = new Set(['NEW_INTENT', 'NEW_LINKED', 'STEP1_ISOLATING', 'STEP2_ISOLATED',
  'STEP3_LINKED', 'STEP3_DELETED', 'RB_ISOLATED', 'RB_RESTORED']);

// step은 마지막 파일 단계다. 링크 직전 의도와 실행 전체의 완료 표식은 기존 state 확장에 남긴다.
// 잠금을 잡은 한 실행에서만 순번을 배정하며 복구 시에는 디스크의 마지막 순번부터 잇는다.
function journal(dir, manifest, records = []) {
  const file = path.join(dir, 'wal.jsonl');
  const byId = new Map(manifest.entries.map((m) => [m.idx, m]));
  const last = new Map();
  let seq = 0;
  let recent;
  for (const r of records) {
    seq = Math.max(seq + 1, r.seq ?? 0);
    if (r.idx != null && STEPS.has(r.step || r.state)) {
      recent = r.idx;
      last.set(r.idx, r);
    }
  }
  return (rec) => {
    const idx = rec.idx ?? recent ?? manifest.entries[0]?.idx;
    const m = byId.get(idx);
    if (!m) return; // 빈 반입은 파일 저널이 없다.
    const prev = last.get(idx);
    const step = STEPS.has(rec.state) ? rec.state
      : prev?.step || prev?.state || (m.op === 'CREATE' ? 'NEW_INTENT' : 'STEP1_ISOLATING');
    const row = {
      schema: WAL_SCHEMA, runId: String(manifest.runId), seq: ++seq, step,
      targetRelPath: m.rel, baseStartHash: m.baseStartHash ?? null,
      postImportHash: rec.postImportHash ?? m.stagedNewHash ?? null,
      fileId: rec.fileId ?? rec.oldFileId ?? prev?.fileId ?? m.stagedNewFileId ?? null,
      stageOldPath: m.stageOldPath, stagedNewPath: m.stagedNewPath ?? null, rollbackStagePath: m.rollbackStagePath,
      ...rec, at: new Date().toISOString(),
    };
    const fd = fs.openSync(file, 'a', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(row) + '\n'); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    if (!last.size) fsyncDir(dir);
    recent = idx;
    last.set(idx, row);
  };
}

// v1만 쓰는 생산자는 JS의 idx와 state가 없어도 된다. 파일 위치는 반드시 검증된 manifest에서 유도한다.
function decodeV1(r, manifest, previous) {
  if (r.schema !== WAL_SCHEMA || r.runId !== String(manifest.runId)
      || !Number.isSafeInteger(r.seq) || r.seq <= previous || !STEPS.has(r.step)) return false;
  const m = manifest.entries.find((e) => e.rel === r.targetRelPath);
  const hash = (v) => v === null || (typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v));
  const string = (v) => v === null || (typeof v === 'string' && !!v);
  if (!m || (r.idx !== undefined && r.idx !== m.idx) || !hash(r.baseStartHash) || !hash(r.postImportHash)
      || ![r.fileId, r.stageOldPath, r.stagedNewPath, r.rollbackStagePath].every(string)
      || r.baseStartHash !== (m.baseStartHash ?? null)
      || (['NEW_LINKED', 'STEP3_LINKED'].includes(r.step) && (!r.postImportHash || !r.fileId))) return false;
  if (r.state !== undefined) return !STEPS.has(r.state) || r.state === r.step;
  r.state = r.step;
  r.idx = m.idx;
  if (r.step === 'STEP2_ISOLATED') { r.oldHash ??= r.baseStartHash; r.oldFileId ??= r.fileId; }
  if (r.step === 'RB_ISOLATED') r.hash ??= r.postImportHash;
  if (r.step === 'RB_RESTORED') r.action ??= m.op === 'CREATE' ? 'removed_new' : 'restored_original';
  return true;
}

function copySynced(source, dest, mode) {
  fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(dest, 0o600);
  const fd = fs.openSync(dest, 'r+');
  try {
    fs.fsyncSync(fd);
    fs.fchmodSync(fd, mode & 0o777);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}

// 원본 inode(소유자, mode, DACL, 열려 있던 핸들 포함)는 작업 트리에 돌려주고
// 잠근 WAL 안의 백업 이름은 독립 사본으로 교체한다. 작업 트리의 새 파일은 덮지 않는다.
function restoreBackup(m) {
  const src = m.stageOldPath;
  const st = fs.lstatSync(src);
  if (!st.isFile()) throw new Error('invalid_backup');
  const copy = src + '.copy-' + crypto.randomUUID();
  copySynced(src, copy, st.mode);
  const existing = fs.lstatSync(m.target, { throwIfNoEntry: false });
  if (!existing) fs.linkSync(src, m.target);
  else if (!existing.isFile() || fileIdOf(m.target) !== fileIdOf(src)) throw new Error('restore_target_changed');
  // Windows는 읽기 전용 파일을 rename의 교체 대상으로 허용하지 않는다.
  // 작업 트리에 원본이 연결된 뒤 WAL 쪽 링크만 끊는다. 쓰기 속성은 건드리지 않는다.
  if (process.platform === 'win32' && !(st.mode & 0o200)) fs.unlinkSync(src);
  fs.renameSync(copy, src);
  fsyncDir(path.dirname(src));
}

function writeJsonSync(file, data) {
  const fd = fs.openSync(file, 'w');
  try { fs.writeSync(fd, JSON.stringify(data, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

const RUN_WAL_STATES = new Set(['COMMITTED', 'COMMITTED_PRESERVED', 'ROLLED_BACK']);
const KNOWN_WAL_STATES = new Set([...RUN_WAL_STATES, ...STEPS, 'STEP2B_LINKING', 'Q_ISOLATING', 'RB_ISOLATING', 'RB_APPLYING']);
/** GA10·GA35: 상태별 필수 칸(비어 있지 않은 문자열)과 RB_RESTORED가 적을 수 있는 동작. */
const WAL_REQUIRED = Object.freeze({ NEW_LINKED: ['fileId', 'postImportHash'], STEP3_LINKED: ['fileId', 'postImportHash'], STEP2_ISOLATED: ['oldHash', 'oldFileId'], RB_ISOLATED: ['hash', 'fileId'], RB_RESTORED: ['action'] });
const RB_ACTIONS = new Set(['removed_new', 'restored_original', 'untouched', 'already_restored', 'preserved_user_edit', 'preserved_external', 'preserved_user_delete',
  'preserved_backup', 'preserved_possible_user_delete', 'preserved_post_restore_delete']);
/** GB10·GA10·GA35: 손상 줄·상태별 필수 칸이 빠진 줄·모르는 RB_RESTORED 동작이 있으면 null. */
function readWal(walDir, manifest) {
  let seq = -1;
  const file = path.join(walDir, 'wal.jsonl');
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    let r;
    try { r = JSON.parse(l); } catch { return null; }
    if (r?.schema !== undefined) {
      if (!decodeV1(r, manifest, seq)) return null;
      seq = r.seq;
    }
    if (!r || typeof r !== 'object' || Array.isArray(r) || !KNOWN_WAL_STATES.has(r.state) || (!RUN_WAL_STATES.has(r.state) && !(Number.isInteger(r.idx) && r.idx >= 0))) return null;
    if ((WAL_REQUIRED[r.state] || []).some((k) => typeof r[k] !== 'string' || !r[k])) return null;
    if (r.state === 'RB_RESTORED' && !RB_ACTIONS.has(r.action)) return null;
    out.push(r);
  }
  return out;
}

class SimulatedCrash extends Error { constructor(at) { super(`simulated crash after ${at}`); this.code = 'SIMULATED_CRASH'; } }

function walDirFor(repoRoot, runId) { return path.join(repoRoot, LOOP_DIR, `wal-${runId}`); }

function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

/**
 * GE8: WAL 폴더 안 배타 잠금(wal.lock, wx). 보유 프로세스가 죽은 낡은 잠금만 원자 이동으로 회수하고,
 * 옮긴 내용이 판정한 내용과 다르면(그 사이 다른 회수자가 새로 잡았으면) 되돌려 놓고 물러난다.
 * GA59: 잡으면 { path, token }을 돌려주고, 해제는 파일의 token이 내 것일 때만 지운다.
 * GF10·GF11: 폴더를 막 만든 쪽과 그 폴더를 발견한 쪽이 겹쳐도, 이 잠금 파일을 만든 하나만 폴더의 주인이다(폴더가 사라졌으면 null).
 * @returns {{path:string, token:string}|null} 못 잡으면 null
 */
function acquireWalLock(walDir, name = 'wal.lock') {
  const lock = path.join(walDir, name);
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = crypto.randomBytes(8).toString('hex');
    try {
      const fd = fs.openSync(lock, 'wx');
      try { fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now(), token })); } finally { fs.closeSync(fd); }
      return { path: lock, token };
    } catch (e) { if (e.code === 'ENOENT') return null; if (e.code !== 'EEXIST') throw e; }
    let raw = '';
    try { raw = fs.readFileSync(lock, 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    let pid = null;
    try { pid = JSON.parse(raw).pid; } catch { pid = null; }
    const young = (p, ms) => { try { return Date.now() - fs.statSync(p).mtimeMs < ms; } catch { return false; } };
    if (Number.isInteger(pid) ? pidAlive(pid) : young(lock, 10_000)) return null;
    if (!fs.existsSync(walDir)) return null;
    const reap = require('../lib/OS잠금.js').OS잠금(`${lock}.reap.sqlite`, { 기다림ms: 2000 });
    if (reap.busy) return null;
    try {
      let again = null;
      try { again = fs.readFileSync(lock, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (again === null) continue;
      if (again !== raw) return null;
      const grave = `${lock}.stale-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
      try { fs.renameSync(lock, grave); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      let got = null;
      try { got = fs.readFileSync(grave, 'utf8'); } catch { got = null; }
      if (got !== raw) { try { fs.linkSync(grave, lock); } catch { /* 이미 새 잠금이 있다 */ } fs.rmSync(grave, { force: true }); return null; }
      fs.rmSync(grave, { force: true });
    } finally { reap.풀기(); }
  }
  return null;
}
function releaseWalLock(lock) {
  if (!lock || typeof lock !== 'object') return;
  try {
    let cur = null;
    try { cur = JSON.parse(fs.readFileSync(lock.path, 'utf8')).token; } catch { return; } // 없거나 깨졌으면 내 것이 아니다
    if (cur === lock.token) fs.rmSync(lock.path, { force: true });
  } catch { /* 폴더째 지워졌을 수 있다 */ }
}

/** GA54: 저장소 루트부터 대상 부모까지 폴더의 파일 ID 사슬. */
function ancestorChain(root, rel) {
  const out = [{ rel: '', id: fileIdOf(root) }];
  let cur = '';
  for (const seg of diskRel(rel).split('/').slice(0, -1)) {
    cur = cur ? `${cur}/${seg}` : seg;
    out.push({ rel: cur, id: fileIdOf(path.join(root, cur)) });
  }
  return out;
}
/** GA54: 링크 상위 폴더가 없고, 기록한 폴더 사슬이 그대로인가(중간 정션·폴더 바꿔치기 TOCTOU 차단). */
function ancestorsStable(root, m) {
  try { assertNoLinkedAncestors(root, m.rel); } catch { return false; }
  if (!Array.isArray(m.ancestors)) return true;
  return m.ancestors.every((a) => fileIdOf(path.join(root, a.rel)) === a.id);
}

/** WAL 폴더에 남은 작업 흔적(잠금 파일 밖) — 비어 있지 않으면 아무도 함부로 걷지 않는다. */
const walRemnants = (dir) => fs.readdirSync(dir).filter((n) => !n.startsWith('wal.lock'));
/** GA56·GF14: 격리한 원본(old-*)에 늦게 쓰인 사용자 편집. missingOk면 이미 걷힌 백업은 넘긴다. */
const statSig = (p) => { const s = fs.lstatSync(p, { bigint: true }); return `${s.nlink}:${s.ctimeNs}:${s.mtimeNs}:${s.size}`; };
const lateEdits = (entries, missingOk = false) => entries.filter((m) => {
  if (m.op === 'CREATE') return false;
  const h = hashOrNull(m.stageOldPath);
  if (h === null) return !missingOk;
  return h !== m.baseStartHash || (m.oldSig && statSig(m.stageOldPath) !== m.oldSig); // GB7: 열린 fd의 지연 쓰기·링크 추가
}).map((m) => m.rel);

/**
 * 6단계 WAL 반입.
 * @param {object} o
 * @param {string} o.repoRoot
 * @param {string} o.runId
 * @param {{rel:string, op:'CREATE'|'MODIFY'|'DELETE', baseStartHash:string|null, sourcePath?:string}[]} o.entries
 * @param {string} [o.__testCrashAfter] 예: 'NEW_LINKED:0' — 그 WAL 기록 직후 프로세스 사망을 흉내 낸다.
 * @param {boolean} [o.__testNativeCrash] 네이티브 프로세스를 실제 종료시켜 복구를 시험한다.
 * @returns {{code:number, walDir:string, imported?:string[], reason?:string, recovery?:object}}
 */
function commitWithWal({ repoRoot, runId = newRunId(), entries = [], __testCrashAfter, __testNativeCrash = false, __testBeforeCommitted, __testAfterCommitted, platform = process.platform, timeoutMs } = {}) {
  const root = path.resolve(repoRoot);
  if (!RUN_ID_RE.test(String(runId))) throw new LoopExit(EXIT.ARG, 'bad_run_id', { runId });
  const walDir = walDirFor(root, runId);
  // GF13: 원본이나 WAL 폴더를 건드리기 전에 항목 형식을 모두 본다
  for (const e of entries) {
    const bad = !['CREATE', 'MODIFY', 'DELETE'].includes(e && e.op) ? 'op'
      : e.op !== 'CREATE' && !/^[0-9a-f]{64}$/i.test(String(e.baseStartHash ?? '')) ? 'baseStartHash'
        : e.op !== 'DELETE' && !(typeof e.sourcePath === 'string' && fs.statSync(e.sourcePath, { throwIfNoEntry: false })?.isFile()) ? 'sourcePath'
          : e.op !== 'DELETE' && !/^[0-9a-f]{64}$/i.test(String(e.sourceHash ?? '')) ? 'sourceHash' : null; // GA5·GA25: 동결 해시 없는 반입은 받지 않는다
    if (bad) throw new LoopExit(EXIT.ARG, 'bad_entry', { rel: e && e.rel, field: bad });
  }
  assertNoLinkedAncestors(root, `${path.relative(root, walDir)}/x`);
  const seen = new Set();
  const normalized = entries.map(e => {
    const rel = diskRel(e.rel ?? e.targetRelPath);
    const windows = (platform || process.platform) === 'win32';
    const key = windows ? rel.normalize('NFC').toLowerCase() : rel;
    if (windows && rel.split('/').some(part => /^\.*(?:git|gi[0-9a-f]{4})~/i.test(part))) {
      throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel, walDir });
    }
    if (!isSafeRel(rel) || /:|\/$/.test(rel) || seen.has(key) || /^(?:\.git|\.tmp\/워커검수루프)(?:\/|$)/i.test(rel)) {
      throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel });
    }
    if (isSanctuaryPath(rel)) throw new LoopExit(EXIT.ARG, 'sanctuary_path', { rel, rule: sanctuaryMatch(rel) });
    assertNoLinkedAncestors(root, rel);
    seen.add(key);
    return {
      rel, op: e.op, baseStartHash: e.op === 'CREATE' ? null : String(e.baseStartHash).toLowerCase(),
      baseStartFileId: e.baseStartFileId ?? e.baseFileId ?? e.fileId,
      sourcePath: e.op === 'DELETE' ? undefined : path.resolve(e.sourcePath),
      sourceHash: e.sourceHash, mode: Number.isInteger(e.mode) ? e.mode : undefined,
    };
  });
  for (const key of seen) {
    for (let i = key.indexOf('/'); i !== -1; i = key.indexOf('/', i + 1)) {
      if (seen.has(key.slice(0, i))) throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel: key, walDir });
    }
  }
  const legacy = () => commitLegacy({ root, walDir, runId, entries: normalized,
    __testCrashAfter, __testBeforeCommitted, __testAfterCommitted, platform });
  // Existing in-process test fixtures use callbacks and SimulatedCrash. An
  // explicit native crash test instead terminates the subprocess without a frame.
  if ((platform || process.platform) !== process.platform
      || typeof __testBeforeCommitted === 'function' || typeof __testAfterCommitted === 'function'
      || (__testCrashAfter && !__testNativeCrash)) return legacy();
  const result = runWal('wal-commit', root, { runId: String(runId), entries: normalized, __testCrashAfter }, legacy, timeoutMs);
  if (result.code === EXIT.ARG || result.code === EXIT.SCOPE) {
    const meta = { walDir: result.walDir ?? walDir, recovery: result.recovery };
    throw Object.assign(new LoopExit(result.code, result.reason, { ...result.detail, ...meta }), meta);
  }
  return result;
}

function runWal(cmd, workspaceRoot, payload, jsFallback, timeoutMs = 120000) {
  const frame = runNativeCommandSync({ cmd, workspaceRoot, payload, isMutating: true, timeoutMs, jsFallback });
  if (!Number.isInteger(frame.result?.code) || (frame.meta.engine === 'rust' && frame.exitCode !== frame.result.code)) {
    const code = 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED';
    throw Object.assign(new Error(code, { cause: new Error(frame.error || 'invalid WAL response') }), { code });
  }
  return frame.result;
}

function commitLegacy({ root, walDir, runId, entries, __testCrashAfter, __testBeforeCommitted, __testAfterCommitted, platform }) {
  fs.mkdirSync(path.dirname(walDir), { recursive: true });
  // GE9·GF10: 남아 있는 WAL은 재사용하지 않는다(먼저 --복구). 폴더를 지우고 다시 만들지 않고, 잠금을 잡은 하나가 빈 폴더를 이어 쓴다(GA15)
  try { fs.mkdirSync(walDir, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const lock = acquireWalLock(walDir); // GE8
  if (!lock) return { code: EXIT.CONFLICT, walDir, reason: 'wal_exists' };
  if (walRemnants(walDir).length) { releaseWalLock(lock); return { code: EXIT.CONFLICT, walDir, reason: 'wal_exists' }; }
  // GF8: 반입본을 쓰기 전에 WAL 폴더를 현재 사용자 단독으로 잠근다
  const walDacl = protectRunDir(walDir, platform);
  if (!['ok', 'skipped'].includes(walDacl.status)) {
    fs.rmSync(walDir, { recursive: true, force: true });
    return { code: EXIT.CONFLICT, walDir, reason: 'wal_dir_dacl_failed', detail: walDacl };
  }
  let committedAndRemoved = false;

  // GA55: walVersion 2 — STEP2B_LINKING이 있는 판(STEP2_ISOLATED는 확실히 링크 전)
  const manifest = { runId, repoRoot: root, platform, walVersion: 2, createdAt: new Date().toISOString(), entries: [] };
  try { entries.forEach((e, i) => {
    const { rel } = e;
    assertNoLinkedAncestors(root, rel); // GE2
    const target = path.join(root, rel);
    const stagedNewPath = e.op === 'DELETE' ? null : path.join(walDir, `new-${i}`);
    if (stagedNewPath) {
      const mode = Number.isInteger(e.mode) ? e.mode : fs.statSync(e.sourcePath).mode;
      copySynced(e.sourcePath, stagedNewPath, mode);
      if (sha256File(stagedNewPath) !== String(e.sourceHash).toLowerCase()) throw new LoopExit(EXIT.SCOPE, 'targets_modified_after_freeze', { rel, stage: 'wal' });
    }
    manifest.entries.push({
      idx: i, rel, op: e.op, target, baseStartHash: e.baseStartHash,
      baseStartFileId: e.op === 'CREATE' ? null : e.baseStartFileId ?? fileIdOf(target), execBits: stagedNewPath ? fs.statSync(stagedNewPath).mode & 0o111 : 0,
      stagedNewPath, stagedNewHash: stagedNewPath ? sha256File(stagedNewPath) : null, stagedNewFileId: stagedNewPath ? fileIdOf(stagedNewPath) : null,
      stageOldPath: path.join(walDir, `old-${i}`), rollbackStagePath: path.join(walDir, `rb-${i}`), quarantinePath: path.join(walDir, `q-${i}`),
    });
  }); } catch (err) {
    // 원본은 아직 건드리지 않았다 — 같은 runId로 다시 시도할 수 있게 WAL 폴더를 걷는다
    fs.rmSync(walDir, { recursive: true, force: true });
    throw err;
  }
  try {
    writeJsonSync(path.join(walDir, 'manifest.json'), manifest);
    fsyncDir(path.dirname(walDir));
    fsyncDir(walDir);
  } catch (err) { releaseWalLock(lock); throw err; }
  const append = journal(walDir, manifest);

  const crashCheck = (state, idx) => { if (__testCrashAfter && __testCrashAfter === `${state}:${idx}`) throw new SimulatedCrash(`${state}:${idx}`); };
  const record = (idx, state, extra = {}) => { append({ idx, state, ...extra }); crashCheck(state, idx); };
  // GA54: 실제 격리·링크 직전마다 상위 폴더 사슬(파일 ID)이 준비 때 그대로인지 다시 본다
  const assertStable = (m) => { if (!ancestorsStable(root, m)) throw new LoopExit(EXIT.CONFLICT, 'ancestor_changed', { rel: m.rel }); };
  // GA18: POSIX 백업 자리는 대상 이동·COMMITTED 기록 전에 고유 이름으로 먼저 잡는다(같은 runId 재실행도 겹치지 않는다)
  const keep = platform !== 'win32' && manifest.entries.some((m) => m.op !== 'CREATE');
  let retainedBackupDir;
  if (keep) {
    try { retainedBackupDir = fs.mkdtempSync(path.join(root, LOOP_DIR, `posix-backup-${runId}-`)); fs.chmodSync(retainedBackupDir, 0o700); }
    catch (err) { releaseWalLock(lock); fs.rmSync(walDir, { recursive: true, force: true }); throw err; }
  }

  try {
    // 같은 볼륨 확인 (EXDEV 원천 제거) + 상위 폴더 사슬 기록(GA54)
    const walDev = fs.statSync(walDir).dev;
    for (const m of manifest.entries) {
      fs.mkdirSync(path.dirname(m.target), { recursive: true });
      if (fs.statSync(path.dirname(m.target)).dev !== walDev) throw new LoopExit(EXIT.CONFLICT, 'cross_volume', { rel: m.rel });
      assertNoLinkedAncestors(root, m.rel);
      m.ancestors = ancestorChain(root, m.rel);
    }
    writeJsonSync(path.join(walDir, 'manifest.json'), manifest);
    fsyncDir(walDir);

    for (const m of manifest.entries) {
      if (m.op === 'CREATE') {
        if (platform === 'win32') {
          // GE6: 목적지 폴더에 빈 탐침 파일을 만들어 그 상속 DACL을 반입본에 보호 상태로 먼저 입힌 뒤에야 목적지에 노출한다
          const probe = path.join(path.dirname(m.target), `.synk-wal-dacl-${runId}-${m.idx}`);
          fs.writeFileSync(probe, '', { flag: 'wx' });
          let pr;
          try { pr = isolateFile({ path: probe, dest: path.join(walDir, `probe-${m.idx}`), daclTo: m.stagedNewPath }, platform); }
          finally { fs.rmSync(probe, { force: true }); }
          if (pr.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `dacl_preapply_${pr.status}`, { rel: m.rel, pr });
        }
        assertStable(m);
        record(m.idx, 'NEW_INTENT');
        try { fs.linkSync(m.stagedNewPath, m.target); }
        catch (err) { if (err.code === 'EEXIST') throw new LoopExit(EXIT.CONFLICT, 'create_conflict_exists', { rel: m.rel }); throw err; }
        crashCheck('NEW_LINK_MADE', m.idx);
        // GC28·GA57: 목적지 부모 기준 상속 DACL로 다시 계산하되, 경로가 아직 내 반입본(같은 파일 ID)일 때만 손댄다
        const inh = applyInheritedDacl(m.target, '', platform, m.stagedNewFileId);
        if (inh.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `dacl_inherit_${inh.status}`, { rel: m.rel, inh });
        // GF7: 목적지를 다시 읽으면 직후의 사용자 원자 저장 파일을 내 것으로 적을 수 있다 — 하드링크 원본의 ID를 적는다
        record(m.idx, 'NEW_LINKED', { fileId: fileIdOf(m.stagedNewPath), postImportHash: m.stagedNewHash });
        continue;
      }
      assertStable(m);
      record(m.idx, 'STEP1_ISOLATING', { fileId: m.baseStartFileId });
      if (m.baseStartFileId && m.baseStartFileId !== fileIdOf(m.target)) {
        throw new LoopExit(EXIT.CONFLICT, 'isolate_file_id_mismatch', { rel: m.rel });
      }
      const iso = isolateFile({ path: m.target, dest: m.stageOldPath, expectHash: m.baseStartHash, daclTo: m.op === 'MODIFY' ? m.stagedNewPath : '', execBits: m.execBits }, platform);
      if (iso.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `isolate_${iso.status}`, { rel: m.rel, iso });
      if (m.baseStartFileId && m.baseStartFileId !== iso.fileId) {
        throw new LoopExit(EXIT.CONFLICT, 'isolate_file_id_mismatch', { rel: m.rel });
      }
      if (platform === 'win32' && m.stagedNewPath) {
        fs.chmodSync(m.stagedNewPath, fs.statSync(m.stageOldPath).mode & 0o777);
      }
      m.oldSig = statSig(m.stageOldPath);
      record(m.idx, 'STEP2_ISOLATED', { oldHash: iso.hash, oldFileId: iso.fileId, srcProtected: iso.srcProtected !== false });
      if (m.op === 'MODIFY') {
        assertStable(m);
        record(m.idx, 'STEP2B_LINKING'); // GE3: 이 기록 뒤 A가 없으면 링크 전 사망인지 사용자 삭제인지 가를 수 없다 — 복구는 원본을 되살리지 않고 보존한다
        try { fs.linkSync(m.stagedNewPath, m.target); }
        catch (err) { if (err.code === 'EEXIST') throw new LoopExit(EXIT.CONFLICT, 'modify_conflict_recreated', { rel: m.rel }); throw err; }
        crashCheck('MODIFY_LINK_MADE', m.idx);
        // GC27: 원본이 부모 권한 상속 상태였으면 보호 DACL을 남기지 않고 상속 상태로 승계한다
        if (iso.srcProtected === false) {
          const inh = applyInheritedDacl(m.target, iso.srcSddl, platform, m.stagedNewFileId);
          if (inh.status !== 'ok') throw new LoopExit(EXIT.CONFLICT, `dacl_inherit_${inh.status}`, { rel: m.rel, inh });
        }
        record(m.idx, 'STEP3_LINKED', { fileId: fileIdOf(m.stagedNewPath), postImportHash: m.stagedNewHash });
      } else {
        record(m.idx, 'STEP3_DELETED');
      }
    }
    if (typeof __testBeforeCommitted === 'function') __testBeforeCommitted({ walDir, manifest });
    // GF15: 완료를 기록하기 전에 목적지 폴더의 이름 변경부터 디스크에 내린다
    for (const dir of new Set(manifest.entries.map((m) => path.dirname(m.target)))) fsyncDir(dir);
    fsyncDir(walDir);
    // GA56·GF14: 미리 열어 둔 쓰기 핸들로 old-* inode에 늦게 쓴 사용자 편집이 있으면 WAL 폴더를 지우지 않고 보존한다(완료 기록 앞뒤로 본다)
    const preserveLate = () => {
      const late = lateEdits(manifest.entries);
      if (!late.length) return null;
      if (retainedBackupDir) try { fs.rmdirSync(retainedBackupDir); } catch { /* 비어 있지 않으면 남긴다 */ }
      append({ state: 'COMMITTED_PRESERVED', files: late });
      return { code: EXIT.CONFLICT, walDir, reason: 'late_in_place_edit_preserved', files: late, imported: manifest.entries.map((m) => m.rel) };
    };
    const before = preserveLate();
    if (before) return before;
    append({ state: 'COMMITTED' });
    if (typeof __testAfterCommitted === 'function') __testAfterCommitted({ walDir, manifest });
    const afterwards = preserveLate();
    if (afterwards) return afterwards;
    if (keep) {
      fs.copyFileSync(path.join(walDir, 'manifest.json'), path.join(retainedBackupDir, 'manifest.json'));
      for (const m of manifest.entries) if (m.op !== 'CREATE') fs.renameSync(m.stageOldPath, path.join(retainedBackupDir, `old-${m.idx}`));
      fsyncDir(retainedBackupDir);
    }
    fs.rmSync(walDir, { recursive: true, force: true });
    committedAndRemoved = true; // GA59: 잠금도 폴더와 함께 사라졌다 — 같은 경로에 새로 생긴 남의 잠금을 지우지 않는다
    return { code: EXIT.PASS, walDir, imported: manifest.entries.map((m) => m.rel), retainedBackupDir };
  } catch (err) {
    if (retainedBackupDir) try { fs.rmdirSync(retainedBackupDir); } catch { /* 비어 있지 않으면 남긴다 */ }
    if (err instanceof SimulatedCrash) { releaseWalLock(lock); throw err; } // 시험용 사망: 보유 프로세스가 죽은 것과 같게 잠금을 놓는다
    const recovery = recoverInDirectory(walDir, root, platform);
    const reason = err instanceof LoopExit ? err.reason : `error:${err.message}`;
    return { code: EXIT.CONFLICT, walDir, reason, detail: err.detail, recovery };
  } finally {
    if (!committedAndRemoved) releaseWalLock(lock);
  }
}

/**
 * 마지막 확정 WAL 단계로 결정론 역순 롤백·크래시 복구 (설계서 6-2절 3번).
 * 반입 뒤 사용자가 고치거나 지운 파일은 절대 옛 백업으로 덮거나 되살리지 않는다.
 * @returns {{code:number, items:object[], walDir:string}}
 */
function recoverOrRollbackWal({ walDir, repoRoot, runId, platform = process.platform, timeoutMs, __testCrashAfter } = {}) {
  const dir = path.resolve(walDir || walDirFor(path.resolve(repoRoot), runId));
  // GF5: 잠금을 만들거나 지우기 전에, 정본 자리 <repoRoot>/.tmp/워커검수루프/wal-<runId>(링크 아님)인지부터 본다
  const base = repoRoot ? path.resolve(repoRoot) : path.resolve(dir, '..', '..', '..');
  const id = path.basename(dir).replace(/^wal-/, '');
  let canonicalDir = RUN_ID_RE.test(id) && samePath(dir, walDirFor(base, id));
  if (canonicalDir) { try { assertNoLinkedAncestors(base, `${path.relative(base, dir)}/x`); } catch { canonicalDir = false; } }
  if (!canonicalDir) return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_repo_mismatch' };
  if ((platform || process.platform) !== process.platform) return recoverLegacy(dir, base, platform);
  return runWal('wal-recover', base, { walDir: dir, runId: id, __testCrashAfter },
    () => recoverLegacy(dir, base, platform), timeoutMs);
}

function recoverLegacy(dir, base, platform) {
  if (!fs.existsSync(dir)) return { code: EXIT.PASS, walDir: dir, items: [], note: 'no_wal' };
  const lock = acquireWalLock(dir);
  if (!lock) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'wal_locked', reason: 'wal_locked' };
  try {
    const r = recoverInDirectory(dir, base, platform);
    if (r.code !== EXIT.PASS) r.reason ??= r.note || 'conflict';
    return r;
  } finally { releaseWalLock(lock); }
}

// 반입기 또는 복구기가 배타 잠금을 소유한 뒤에만 매니페스트를 연다.
function recoverInDirectory(dir, root, platform) {
  const manifestFile = path.join(dir, 'manifest.json');
  if (!fs.existsSync(manifestFile)) {
    const files = walRemnants(dir);
    if (files.length) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'corrupt_wal_missing_manifest', files };
    fs.rmSync(dir, { recursive: true, force: true });
    return { code: EXIT.PASS, walDir: dir, items: [], note: 'empty_wal_removed' };
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    if (!Array.isArray(manifest.entries)) throw new Error('missing entries');
  } catch { return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'corrupt_manifest' }; }
  if (typeof manifest.repoRoot !== 'string' || !manifest.repoRoot || !samePath(manifest.repoRoot, root) || !RUN_ID_RE.test(String(manifest.runId)) || !samePath(dir, walDirFor(root, manifest.runId))) {
    return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_repo_mismatch' };
  }
  for (const m of manifest.entries || []) {
    const rel = diskRel(m?.rel ?? m?.targetRelPath);
    if (!m || !Number.isInteger(m.idx) || m.idx < 0 || !isSafeRel(rel) || isSanctuaryPath(rel) || !samePath(String(m.target || ''), path.join(root, rel))) {
      return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_target_rejected', rel: m.rel };
    }
    m.rel = rel;
    m.target = path.join(root, rel); // GF12: 링크된 상위 폴더는 recoverLocked가 항목별로 막는다(나머지 항목은 끝까지 복원)
    m.stageOldPath = path.join(dir, `old-${m.idx}`);
    m.rollbackStagePath = path.join(dir, `rb-${m.idx}`);
    m.quarantinePath = path.join(dir, `q-${m.idx}`); // GA7: 결정론적 격리 경로
    if (m.stagedNewPath) m.stagedNewPath = path.join(dir, `new-${m.idx}`);
  }
  return recoverLocked(dir, manifest, platform, root);
}

function recoverLocked(dir, manifest, platform, root = manifest.repoRoot) {
  const records = readWal(dir, manifest);
  if (!records) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'corrupt_wal_entry' }; // GB10
  const append = journal(dir, manifest, records);
  const preserved = records.find((r) => r.state === 'COMMITTED_PRESERVED');
  if (preserved) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'late_edit_preserved', files: preserved.files || [] };
  if (records.some((r) => r.state === 'COMMITTED')) {
    const late = lateEdits(manifest.entries, true); // GF14
    if (late.length) return { code: EXIT.CONFLICT, walDir: dir, items: [], note: 'late_edit_preserved', files: late };
    fs.rmSync(dir, { recursive: true, force: true });
    return { code: EXIT.PASS, walDir: dir, items: [], note: 'already_committed' };
  }
  const rolledBack = records.some((r) => r.state === 'ROLLED_BACK');
  const last = new Map();
  const linked = new Map();
  for (const r of records) {
    if (typeof r.idx !== 'number') continue;
    last.set(r.idx, r);
    if (r.state === 'NEW_LINKED' || r.state === 'STEP3_LINKED') linked.set(r.idx, r);
  }
  const items = [];
  let conflict = false;
  const entries = [...manifest.entries].sort((a, b) => b.idx - a.idx);
  for (const m of entries) {
    const rec = last.get(m.idx);
    const item = { idx: m.idx, rel: m.rel, lastState: rec ? rec.state : null };
    try {
      const A = m.target;
      const settled = (action) => { fsyncDir(path.dirname(A)); fsyncDir(dir); append({ idx: m.idx, state: 'RB_RESTORED', action, synced: true }); };
      const link = linked.get(m.idx);
      const restoreOriginal = () => {
        if (m.op === 'CREATE') { if (fs.existsSync(m.rollbackStagePath)) fs.unlinkSync(m.rollbackStagePath); return 'removed_new'; }
        if (hashOrNull(m.stageOldPath) !== (m.baseStartHash || hashOrNull(m.stageOldPath))) throw new Error('backup_hash_mismatch');
        append({ idx: m.idx, state: 'RB_APPLYING', from: rec ? rec.state : null });
        restoreBackup(m);
        return 'restored_original';
      };
      /** rb-* 격리본 기준 판정: 반입본 그대로면 원본 복원, 바뀌었으면 사용자 편집본을 제자리로(GC26). */
      const settleFromRollbackStage = (linkRec) => {
        const h = hashOrNull(m.rollbackStagePath);
        const id = fileIdOf(m.rollbackStagePath);
        if (linkRec && h === linkRec.postImportHash && id === linkRec.fileId) {
          if (fs.existsSync(A)) { conflict = true; return 'preserved_external'; }
          return restoreOriginal();
        }
        if (!fs.existsSync(A)) { fs.linkSync(m.rollbackStagePath, A); conflict = true; return 'preserved_user_edit'; }
        conflict = true;
        return 'preserved_external';
      };
      /** 반입본 되돌리기: rb-*로 옮기기 전에 RB_ISOLATING을 먼저 남긴다(GC26). */
      const rollbackLinked = (linkRec) => {
        append({ idx: m.idx, state: 'RB_ISOLATING' });
        const iso = isolateFile({ path: A, dest: m.rollbackStagePath }, platform);
        if (iso.status === 'enoent') { conflict = true; return 'preserved_user_delete'; }
        if (iso.status !== 'ok') { conflict = true; return `blocked_${iso.status}`; }
        append({ idx: m.idx, state: 'RB_ISOLATED', hash: iso.hash, fileId: iso.fileId });
        return settleFromRollbackStage(linkRec);
      };
      /**
       * GE4: 내 반입본 제거 — 경로명 unlink 대신 쓰기 배제 핸들로 해시를 다시 확인하며 WAL 폴더로 격리 이동한 뒤,
       * 옮긴 것이 정말 반입본(같은 파일 ID)일 때만 지운다. 그 사이 원자 저장으로 바뀐 사용자 파일은 지우지 않는다.
       * @returns {'removed'|string} 'removed' 또는 보존·차단 동작 이름
       */
      let state = rec ? rec.state : null;
      const removeOwnLink = () => {
        // GA7: 격리 경로는 항목마다 고정(q-<idx>)이고, 옮기기 전에 Q_ISOLATING을 먼저 남긴다 — 옮긴 직후 죽어도 다음 복구가 q를 찾는다
        const q = m.quarantinePath || path.join(dir, `q-${m.idx}`);
        append({ idx: m.idx, state: 'Q_ISOLATING', from: state });
        const iso = isolateFile({ path: A, dest: q, expectHash: m.stagedNewHash }, platform);
        if (iso.status === 'hash_mismatch') return 'preserved_user_edit';
        if (iso.status === 'enoent') return 'preserved_user_delete';
        if (iso.status !== 'ok') return `blocked_${iso.status}`;
        if (fileIdOf(q) !== fileIdOf(m.stagedNewPath)) {
          try { fs.linkSync(q, A); fs.unlinkSync(q); } catch { /* A 자리에 새 파일이 있으면 q를 남겨 둔다 */ }
          return 'preserved_external';
        }
        fs.unlinkSync(q);
        return 'removed';
      };
      /** A가 내가 방금 링크한 반입본(파일 ID·해시 모두 일치)인가. ID만 같고 해시가 다르면 제자리 편집이다. */
      const ownLinkState = () => {
        if (!m.stagedNewPath) return 'none';
        const aId = fileIdOf(A);
        if (!aId) return 'absent';
        if (aId !== fileIdOf(m.stagedNewPath)) return 'foreign';
        return hashOrNull(A) === m.stagedNewHash ? 'own' : 'edited';
      };
      if (!ancestorsStable(root, m)) { item.action = 'blocked_ancestor_changed'; conflict = true; items.push(item); continue; }
      if (!rec) {
        const s = m.op === 'CREATE' ? ownLinkState() : 'none';
        if (s === 'own') { const rr = removeOwnLink(); item.action = rr === 'removed' ? 'removed_orphan_link' : rr; conflict ||= rr !== 'removed'; }
        else if (fs.existsSync(m.stageOldPath)) { item.action = 'preserved_orphan_backup'; conflict = true; }
        else if (m.op !== 'CREATE' && !fs.existsSync(A)) { item.action = 'missing_original_and_backup'; conflict = true; }
        else item.action = 'untouched';
        items.push(item); continue;
      }
      // GA54: 상위 폴더 사슬이 반입 준비 때와 다르면(중간 폴더·정션 바꿔치기) 아무것도 옮기지 않고 막는다
      // GA7: 고정 격리 경로 q-<idx>가 남아 있으면 격리 이동 직후 사망이다 — 내 반입본이면 지우고 마무리, 아니면 사용자 파일을 제자리로
      const q = m.quarantinePath || path.join(dir, `q-${m.idx}`);
      let qExists = false;
      try { fs.lstatSync(q); qExists = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (qExists) {
        const own = !!m.stagedNewPath && fileIdOf(q) === fileIdOf(m.stagedNewPath) && hashOrNull(q) === m.stagedNewHash;
        if (own) {
          fs.unlinkSync(q);
          if (fs.existsSync(A)) { item.action = 'preserved_external'; conflict = true; }
          else item.action = m.op === 'CREATE' ? 'removed_new' : restoreOriginal();
        } else if (!fs.existsSync(A)) {
          fs.linkSync(q, A); fs.unlinkSync(q);
          item.action = m.op === 'CREATE' ? 'preserved_external' : 'preserved_user_edit';
          conflict = true;
        } else { item.action = 'preserved_external'; item.quarantine = q; conflict = true; }
        settled(item.action);
        items.push(item);
        continue;
      }
      if (state === 'Q_ISOLATING') state = rec.from || (m.op === 'CREATE' ? 'NEW_INTENT' : 'STEP2_ISOLATED');
      switch (state) {
        case 'NEW_INTENT': {
          // GC24: 하드링크(같은 파일 ID)이고 해시까지 반입본과 같을 때만 지운다.
          // 같은 ID라도 제자리 편집으로 해시가 바뀌었으면 사용자 편집본으로 보존한다. 별개 파일은 외부 작업물로 보존.
          const s = ownLinkState();
          if (s === 'own') { const rr = removeOwnLink(); if (rr === 'removed') item.action = 'removed_new'; else { item.action = rr; conflict = true; } }
          else if (s === 'edited') { item.action = 'preserved_user_edit'; conflict = true; }
          else if (s === 'foreign') { item.action = 'preserved_external'; conflict = true; }
          else item.action = 'untouched';
          break;
        }
        case 'STEP1_ISOLATING': {
          // 격리 이동 전(또는 이동 직후 STEP2 기록 전) 사망
          const oldHere = fs.existsSync(m.stageOldPath);
          if (!fs.existsSync(A) && oldHere && hashOrNull(m.stageOldPath) === m.baseStartHash) {
            item.action = restoreOriginal();
          } else if (oldHere) { // GB11
            if (!fs.existsSync(A)) { restoreBackup(m); item.action = 'preserved_user_edit'; }
            else { item.action = 'preserved_backup'; item.backup = m.stageOldPath; }
            conflict = true;
          } else if (!fs.existsSync(A)) { item.action = 'missing_original_and_backup'; conflict = true; }
          else item.action = 'untouched';
          break;
        }
        case 'STEP2_ISOLATED':
        case 'STEP2B_LINKING':
        case 'STEP3_DELETED': {
          if (!fs.existsSync(A)) {
            // GE3: STEP2B_LINKING 뒤 A가 없으면 사용자가 반입본을 지웠을 수 있다 — 옛 파일을 되살리지 않고 old-* 백업을 남겨 보존한다
            // GA55: walVersion 2 이전 판의 STEP2_ISOLATED는 링크 뒤일 수도 있다 — STEP2B_LINKING과 같이 보존한다
            const legacy = state === 'STEP2_ISOLATED' && m.op === 'MODIFY' && !(Number(manifest.walVersion) >= 2);
            if (state === 'STEP2B_LINKING' || legacy) { item.action = 'preserved_possible_user_delete'; item.backup = m.stageOldPath; conflict = true; }
            else item.action = restoreOriginal();
            break;
          }
          // GC25: 링크 직후 STEP3_LINKED 기록 전에 죽었다면 A는 내가 링크한 반입본이다 → 역순 롤백을 끝낸다
          const s = state !== 'STEP3_DELETED' ? ownLinkState() : 'none';
          if (s === 'own') { const rr = removeOwnLink(); if (rr === 'removed') item.action = restoreOriginal(); else { item.action = rr; conflict = true; } }
          else if (s === 'edited') { item.action = 'preserved_user_edit'; conflict = true; }
          else { item.action = 'preserved_external'; conflict = true; }
          break;
        }
        case 'NEW_LINKED':
        case 'STEP3_LINKED': {
          item.action = rollbackLinked(rec);
          break;
        }
        case 'RB_ISOLATING': {
          // GC26: rb-*가 이미 있으면 격리 이동은 끝났다 — A가 없어도 사용자 삭제가 아니다. rb-* 기준으로 마무리한다.
          if (fs.existsSync(m.rollbackStagePath)) item.action = settleFromRollbackStage(link);
          else if (link) item.action = rollbackLinked(link);
          else { item.action = 'unknown_state'; conflict = true; }
          break;
        }
        case 'RB_ISOLATED': {
          if (fs.existsSync(m.rollbackStagePath)) item.action = settleFromRollbackStage(link || rec);
          else item.action = 'already_restored';
          break;
        }
        case 'RB_APPLYING': {
          if (fs.existsSync(A) && fileIdOf(A) === fileIdOf(m.stageOldPath)) {
            restoreBackup(m);
            item.action = 'restored_original';
          }
          else if (!fs.existsSync(A) && fs.existsSync(m.stageOldPath)) item.action = restoreOriginal(); else { item.action = 'preserved_external'; conflict = true; }
          break;
        }
        case 'RB_RESTORED': {
          // GB9
          item.previous = rec.action;
          item.action = 'already_restored';
          if (rolledBack) { /* 끝난 롤백 뒤의 사용자 삭제·생성은 건드리지 않는다 */ } else if (rec.action === 'restored_original' && !fs.existsSync(A)) {
            // GA7·GA23: 복원 뒤 사라진 파일은 synced 표시와 관계없이 사용자 삭제일 수 있다 — 백업을 되살리지 않고 보존한 채 충돌로 알린다
            item.action = fs.existsSync(m.stageOldPath) ? 'preserved_post_restore_delete' : 'restore_missing'; item.backup = m.stageOldPath;
          } else if (/^removed/.test(rec.action || '') && ownLinkState() === 'own') {
            const rr = removeOwnLink(); item.action = rr === 'removed' ? rec.action : rr;
            if (!/^(?:blocked_|unknown_)/.test(item.action)) settled(item.action); // GA8·GA24·GA34: 다시 지운 이름을 디스크에 내린 뒤에야 ROLLED_BACK을 적는다
          }
          if (/preserved|missing|blocked/.test(`${rec.action} ${item.action}`)) conflict = true;
          break;
        }
        default:
          item.action = 'unknown_state';
          conflict = true;
      }
      if (rec.state !== 'RB_RESTORED' && !/^(?:blocked_|unknown_|missing_)/.test(item.action)) settled(item.action);
    } catch (err) {
      item.action = 'error';
      item.error = err.message;
      conflict = true;
    }
    items.push(item);
  }
  append({ state: 'ROLLED_BACK', conflict });
  if (conflict) return { code: EXIT.CONFLICT, reason: 'conflict', walDir: dir, items };
  const archiveDir = dir + '.rolledback-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');
  // 잠금을 폴더와 함께 옮겨 반입 재시도와 복구 완료 사이의 공백을 없앤다.
  fs.renameSync(dir, archiveDir);
  fs.rmSync(path.join(archiveDir, 'wal.lock'), { force: true });
  fsyncDir(path.dirname(dir));
  return { code: EXIT.PASS, walDir: dir, archiveDir, items };
}

module.exports = {
  isolateFile, applyInheritedDacl, acquireWalLock, releaseWalLock, protectRunDir, daclOnlyOwner,
  fsyncDir, commitWithWal, recoverOrRollbackWal, bridgeSpec, bridgeManifestOk, compileBridgeBytes,
  SimulatedCrash, walDirFor, writeJsonSync, labelLowIntegrity, win32Isolate, DEFAULT_BRIDGE_ROOT,
  lowIntegrityHelper,
};
