'use strict';

const {
  EXIT, LoopExit, LOOP_DIR, within, isUnderDir, sanctuaryMatch, isSanctuaryPath, normalizeRel,
  sha256File, assertNoLinkedAncestors, applyGitIsolation, diskRel,
} = require('./sanctuary.cjs');

const crypto = require('node:crypto');
const fs = require('node:fs');

const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

/**
 * GA53: 원본의 허용·시험 경로(작업 폴더 제외) 상태 지문(rel → 해시). 외부 셸 자식(runShell·runNodeTest)은 인프로세스
 * 감시가 못 보므로, 자식 단계 전후로 이 지문이 바뀌면 원본 직접 쓰기로 본다. 범위 밖 사용자 문서는 보지 않는다(GA6).
 */
function targetStateMap(repoRoot, scopes) {
  const out = new Map();
  const loopAbs = path.join(repoRoot, LOOP_DIR);
  const walk = (rel) => {
    const abs = path.join(repoRoot, rel);
    if (isUnderDir(abs, loopAbs)) return;
    let st;
    try { st = fs.lstatSync(abs); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    if (st.isSymbolicLink()) { let t = ''; try { t = fs.readlinkSync(abs); } catch { t = '?'; } out.set(rel, `link:${t}`); return; }
    if (st.isFile()) { out.set(rel, `${st.mode & 0o111}:${sha256File(abs)}`); return; }
    if (!st.isDirectory()) { out.set(rel, `special:${st.mode}`); return; }
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      walk(`${rel}/${e.name}`);
    }
  };
  for (const sc of new Set(scopes)) walk(sc);
  return out;
}

/** GB2: 원본 성역 파일 지문. */
function sanctuaryStateMap(repoRoot) {
  const out = new Map();
  const walk = (rel) => {
    let ents;
    try { ents = fs.readdirSync(path.join(repoRoot, rel), { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    for (const e of ents) {
      const r = (rel ? `${rel}/${e.name}` : e.name);
      if (e.name === 'node_modules' || e.name === '.git' || within(r, normalizeRel(LOOP_DIR))) continue;
      if (e.isDirectory()) { if (sanctuaryMatch(r)) walk(r); } else if (isSanctuaryPath(r)) for (const [k, v] of targetStateMap(repoRoot, [r])) out.set(k, v);
    }
  };
  walk('');
  return out;
}

/** GB2: git status 변경 경로의 내용 지문. git이 없으면 null. */
function repoDirtyMap(repoRoot) {
  const r = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: repoRoot, env: applyGitIsolation({ ...process.env }, repoRoot), encoding: 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 1 << 26 });
  if (r.status !== 0) return null;
  const rels = [];
  const toks = r.stdout.split('\0');
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t) continue;
    // -z에서는 새 경로가 먼저 나오고 원래 경로가 별도 토큰으로 따라온다.
    const paths = [t.slice(3)];
    if (/[RC]/.test(t.slice(0, 2))) paths.push(toks[++i]);
    for (const name of paths) {
      const rel = diskRel(name).replace(/\/+$/, '');
      if (rel && !within(rel, '.tmp')) rels.push(rel);
    }
  }
  const map = targetStateMap(repoRoot, rels);
  for (const rel of rels) if (!map.has(rel)) map.set(rel, 'absent');
  return map;
}

function diffStateMaps(a, b) {
  const files = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) if (a.get(k) !== b.get(k)) files.push(k);
  return files.sort();
}

/**
 * 일반 파일 목록. 심볼릭 링크·정션·장치 같은 비정규 항목은 조용히 빼지 않고(빼면 DELETE로 둔갑한다) 범위 이탈(13)로 멈춘다(GC23·C5).
 * 폴더를 못 읽으면 그대로 던진다(빈 목록으로 바꾸지 않는다).
 */
function listFiles(root) {
  const out = [];
  const go = (abs, rel) => {
    let ents;
    try { ents = fs.readdirSync(abs, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT' && rel === '') return; throw e; }
    for (const e of ents) {
      if (e.name === 'node_modules' || e.name === '.git' || (rel === '' && e.name === '.synk-tmp')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink() || !(e.isDirectory() || e.isFile())) {
        throw new LoopExit(EXIT.SCOPE, 'irregular_file', { rel: r.normalize('NFC'), root, type: e.isSymbolicLink() ? 'symlink' : 'special' });
      }
      if (e.isDirectory()) go(path.join(abs, e.name), r);
      else out.push(r);
    }
  };
  go(root, '');
  return out.sort();
}

const TEST_FILE = /(^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/u;
function isTestFile(rel) { return TEST_FILE.test(rel); }

/**
 * C8: `node --test`에 넘길 수 있는 실행 시험 파일. 픽스처(JSON 등)·보조 모듈은 넘기지 않는다.
 * `*.test.*`/`*.spec.*` JS·TS 파일이거나, --시험경로에 파일로 명시된 JS·TS 파일.
 */
const RUNNABLE_TEST = /\.(?:test|spec)\.(?:[cm]?js|[cm]?ts)$/u;
function isRunnableTest(rel, testPaths = []) {
  if (RUNNABLE_TEST.test(rel)) return true;
  return /\.(?:[cm]?js|[cm]?ts)$/u.test(rel) && testPaths.some((t) => normalizeRel(t) === normalizeRel(rel));
}

function splitLines(text) {
  const s = String(text);
  if (s === '') return [];
  const lines = s.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * GC32: 순서를 지키는 줄 diff(Myers 최단 편집 거리) = 추가 줄 + 삭제 줄.
 * 블록 순서만 바꿔도 실제로 옮긴 줄 수만큼 센다. 너무 크면(편집 거리 상한 초과) 상한값(n+m)을 돌려준다.
 */
function lineDelta(a, b, cap = 4000) {
  if (a === b) return 0;
  let x = splitLines(a);
  let y = splitLines(b);
  // 공통 앞·뒤를 잘라 계산량을 줄인다
  let pre = 0;
  while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre += 1;
  let suf = 0;
  while (suf < x.length - pre && suf < y.length - pre && x[x.length - 1 - suf] === y[y.length - 1 - suf]) suf += 1;
  x = x.slice(pre, x.length - suf);
  y = y.slice(pre, y.length - suf);
  const n = x.length; const m = y.length;
  if (!n || !m) return n + m;
  // 작은 변경은 상한을 조금 넘더라도 기존 진단에 정확한 줄 수를 유지한다.
  const max = Math.min(n + m, Math.max(256, cap), 4000);
  if (Math.abs(n - m) > max) return n + m;
  // 대규모 전면 교체는 공통 줄이 하나도 없으면 Myers 탐색 없이 끝낸다.
  if (n + m > 8000) {
    const distinct = new Set(x);
    if (!y.some((line) => distinct.has(line))) return n + m;
  }
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let xi = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
      let yi = xi - k;
      while (xi < n && yi < m && x[xi] === y[yi]) { xi += 1; yi += 1; }
      v[off + k] = xi;
      if (xi >= n && yi >= m) return d;
    }
  }
  return n + m;
}

function diffTrees(baseDir, workDir, maxLines = 4000) {
  const baseFiles = new Set(listFiles(baseDir));
  const workFiles = new Set(listFiles(workDir));
  const changed = [];
  for (const rel of new Set([...baseFiles, ...workFiles])) {
    const inBase = baseFiles.has(rel);
    const inWork = workFiles.has(rel);
    if (inBase && inWork) {
      const a = fs.readFileSync(path.join(baseDir, rel));
      const b = fs.readFileSync(path.join(workDir, rel));
      const modeChanged = process.platform !== 'win32'
        && ((fs.statSync(path.join(baseDir, rel)).mode ^ fs.statSync(path.join(workDir, rel)).mode) & 0o111) !== 0;
      if (!a.equals(b) || modeChanged) changed.push({
        rel, op: 'MODIFY', lines: lineDelta(a.toString('utf8'), b.toString('utf8'), maxLines),
        ...(modeChanged ? { modeChanged: true } : {}),
      });
    } else if (inWork) {
      changed.push({ rel, op: 'CREATE', lines: lineDelta('', fs.readFileSync(path.join(workDir, rel), 'utf8')) });
    } else {
      changed.push({ rel, op: 'DELETE', lines: lineDelta(fs.readFileSync(path.join(baseDir, rel), 'utf8'), '') });
    }
  }
  return changed.sort((x, y) => x.rel.localeCompare(y.rel));
}

function enforceScope(changed, scopes) {
  const hit = changed.find((c) => isSanctuaryPath(c.rel));
  if (hit) throw new LoopExit(EXIT.ARG, 'sanctuary_touched', { rel: hit.rel, rule: sanctuaryMatch(hit.rel) });
  const outside = changed.filter((c) => !scopes.some((p) => within(c.rel, p)));
  if (outside.length) throw new LoopExit(EXIT.SCOPE, 'out_of_scope', { files: outside.map((c) => c.rel) });
}

function enforcePatchLimits(changed, maxChangedFiles, maxPatchLines) {
  const lines = changed.reduce((sum, c) => sum + c.lines, 0);
  if (changed.length > maxChangedFiles || lines > maxPatchLines) {
    throw new LoopExit(EXIT.BLOAT, 'patch_bloat', { files: changed.length, lines, maxChangedFiles, maxPatchLines });
  }
}

function copyInto(srcRoot, dstRoot, rels) {
  for (const rel of rels) {
    const src = path.join(srcRoot, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dstRoot, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(src, dst, { recursive: true, filter: (s) => !/[\\/](?:node_modules|\.git)(?:[\\/]|$)/.test(s.slice(srcRoot.length)) });
    setFileModes(dst);
  }
}
function setFileModes(root, mode) {
  const st = fs.lstatSync(root);
  const files = st.isFile() ? [root] : st.isDirectory() ? fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)) : [];
  for (const p of files) fs.chmodSync(p, typeof mode === 'function' ? mode(fs.statSync(p).mode) : mode ?? ((fs.statSync(p).mode | 0o200) & 0o7777));
}

/**
 * GC20: 원본 파일을 한 번만 읽어 그 바이트를 모든 사본(작업·기준)에 쓰고, 같은 바이트로 시작 해시를 잰다.
 * 복사와 해시 사이 틈에 사용자가 원본을 고쳐도 기준 해시는 워커가 받은 내용 그대로라 반입 때 충돌로 잡힌다.
 * 원본의 심볼릭 링크·특수 파일은 조용히 빼지 않고 범위 이탈로 멈춘다.
 * @returns {Map<string,string>} rel → sha256
 */
function copyTree(srcRoot, dstRoots, rels, baseModes = new Map(), baseIds) {
  const hashes = new Map();
  const visited = new Set();
  dstRoots = [...new Set(dstRoots)];
  const copyFile = (rel, initial) => {
    const mode = Number(initial.mode);
    // Record the ID from the very handle that supplies the baseline bytes.
    const fd = fs.openSync(path.join(srcRoot, rel), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    let buf;
    try {
      const st = fs.fstatSync(fd, { bigint: true });
      if (!st.isFile() || st.dev !== initial.dev || st.ino !== initial.ino) {
        throw new LoopExit(EXIT.CONFLICT, 'source_replaced', { rel });
      }
      baseIds?.set(rel, `${st.dev}:${st.ino}`);
      buf = fs.readFileSync(fd);
    } finally { fs.closeSync(fd); }
    for (const d of dstRoots) {
      const dst = path.join(d, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
      fs.writeFileSync(dst, buf, { mode: mode & 0o777 });
      if (process.platform !== 'win32') fs.chmodSync(dst, mode & 0o777); // GE7: 원본보다 넓게 읽히지 않게
    }
    hashes.set(rel, crypto.createHash('sha256').update(buf).digest('hex'));
    baseModes.set(rel, mode & 0o777);
  };
  const walk = (rel) => {
    const abs = path.join(srcRoot, rel);
    if (visited.has(abs)) return;
    visited.add(abs);
    if (isUnderDir(abs, path.join(srcRoot, LOOP_DIR)) || dstRoots.some((dst) => isUnderDir(abs, dst))) return;
    let st;
    try { st = fs.lstatSync(abs, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (st.isSymbolicLink() || !(st.isFile() || st.isDirectory())) throw new LoopExit(EXIT.SCOPE, 'irregular_source_file', { rel });
    if (st.isFile()) { copyFile(rel, st); return; }
    for (const d of dstRoots) fs.mkdirSync(path.join(d, rel), { recursive: true, mode: 0o700 });
    for (const e of fs.readdirSync(path.join(srcRoot, rel), { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      walk(`${rel}/${e.name}`);
    }
  };
  for (const rel of rels) { assertNoLinkedAncestors(srcRoot, rel); walk(rel); } // GE2
  return hashes;
}
const copyWithBaseHashes = copyTree;

/**
 * GA6: 동결 복사 — 각 파일을 한 번만 읽어 그 바이트로 사본을 쓰고 같은 바이트의 해시와 사본 권한을 함께 적는다(listFiles와 같은 범위,
 * node_modules·.git은 계획 밖이라 그대로 복사, 맨 위 .synk-tmp는 뺀다). 반입 계획은 이 맵과 기준 맵만으로 만든다(디스크를 다시 돌지 않는다).
 * @returns {Map<string,{hash:string, mode:number}>}
 */
function freezeSnapshot(fromDir, toDir, mode) {
  fs.rmSync(toDir, { recursive: true, force: true });
  fs.mkdirSync(toDir, { recursive: true, mode: 0o700 });
  const out = new Map();
  const go = (rel) => {
    for (const e of fs.readdirSync(path.join(fromDir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name; const src = path.join(fromDir, r); const dst = path.join(toDir, r);
      if (!rel && e.name === '.synk-tmp') continue;
      if (e.name === 'node_modules' || e.name === '.git') { fs.cpSync(src, dst, { recursive: true }); setFileModes(dst, mode); continue; }
      if (e.isSymbolicLink() || !(e.isDirectory() || e.isFile())) throw new LoopExit(EXIT.SCOPE, 'irregular_file', { rel: r.normalize('NFC'), root: fromDir, type: e.isSymbolicLink() ? 'symlink' : 'special' });
      if (e.isDirectory()) { fs.mkdirSync(dst, { mode: 0o700 }); go(r); continue; }
      const srcMode = fs.lstatSync(src).mode; const buf = fs.readFileSync(src);
      fs.writeFileSync(dst, buf, { flag: 'wx' });
      fs.chmodSync(dst, typeof mode === 'function' ? mode(srcMode) : srcMode & 0o7777);
      out.set(r, { hash: crypto.createHash('sha256').update(buf).digest('hex'), mode: fs.statSync(dst).mode & 0o777, sourceMode: srcMode & 0o777 });
    }
  };
  go('');
  return out;
}
/** GA6: 기준 맵(rel → 해시)과 동결 맵(rel → {hash, mode})만으로 CREATE·MODIFY·DELETE를 확정한다. DELETE는 기준에 있고 동결본에 없는 것만. */
function planFrozenChanges(baseMap, frozenMap, baseModes = new Map()) {
  const out = [];
  for (const rel of new Set([...baseMap.keys(), ...frozenMap.keys()])) {
    const b = baseMap.get(rel); const f = frozenMap.get(rel);
    if (!f) { out.push({ rel, op: 'DELETE' }); continue; }
    const modeChanged = process.platform !== 'win32' && baseModes.has(rel) && ((baseModes.get(rel) ^ (f.sourceMode ?? f.mode)) & 0o111) !== 0;
    if (f.hash !== b || modeChanged) out.push({
      rel, op: b === undefined ? 'CREATE' : 'MODIFY', sourceHash: f.hash, mode: f.sourceMode ?? f.mode,
      ...(modeChanged ? { modeChanged: true } : {}),
    });
  }
  return Object.freeze(out.sort((x, y) => x.rel.localeCompare(y.rel)).map((c) => Object.freeze(c)));
}

function snapshot(fromDir, toDir, mode) {
  fs.rmSync(toDir, { recursive: true, force: true });
  fs.mkdirSync(toDir, { recursive: true, mode: 0o700 });
  fs.cpSync(fromDir, toDir, { recursive: true });
  setFileModes(toDir, mode);
}

// ───── r6 GA2: 삭제 예정 경로 출몰 감시 프로세스 ─────

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/**
 * GA3·GA4·CA1·CA2: Linux 커널 inotify 감시기(python3 ctypes, 표준 라이브러리만). Node fs.watch는 커널 mask를 버려 새로 만들기(IN_CREATE)와
 * 이름 바꿔 들여오기(IN_MOVED_TO)를 똑같이 'rename'으로 주므로, inotify_add_watch를 직접 걸고 사건마다 mask를 JSONL로 넘긴다.
 * argv: 사본 폴더, { interest: 관심 폴더[], required: 반드시 붙일 폴더[], failWatch, lagMs, watchedFile }.
 * 출력: ready · fail · unavailable · overflow · ev{rel, mask, self?, add?, trackedMove?, lnk?}.
 * r2 GA2: .git · node_modules를 뺀 사본 안 모든 실제 폴더에 감시를 건다(관심 폴더가 아닌 곳의 등록 실패는 무시 — CA7). 폴더 이동은 cookie로 짝을 맞춰,
 *  사본 안에서 지켜보던 폴더가 옮겨 오면(trackedMove) 다음 사건을 읽기 전에 그 폴더와 하위 감시의 경로를 새 자리로 바꾼다 — 옮긴 직후 안에서 지운 파일도 새 경로로 읽힌다.
 * r2 A1·CA1: 폴더가 사라지거나(IN_IGNORED) 짝 없이 나가면(IN_MOVE_SELF · 남은 MOVED_FROM) 그 경로 아래의 하위 감시 가운데 지금 디스크의 폴더(dev, ino)와
 *  맞지 않는 것을 모두 뗀다. 감시 여부는 경로 문자열이 아니라 (경로, dev, ino)로 대조한다.
 * r2 GA3: 관심 경로에 폴더가 아닌 것이 생기면 그 자리에서 lstat해 심볼릭 링크인지(lnk)만 싣는다.
 * stdin에 글이 오면 커널 대기열을 다 비운 뒤 flushed로 답한다. stdin이 닫히면(감시 프로세스가 끝나면) 함께 끝난다.
 */
const INOTIFY_WATCH_PY = String.raw`import ctypes, errno, json, os, select, stat, struct, sys, time
root = sys.argv[1]; spec = json.loads(sys.argv[2])
def out(o):
    sys.stdout.write(json.dumps(o) + '\n'); sys.stdout.flush()
try:
    libc = ctypes.CDLL('libc.so.6', use_errno=True)
    init1 = libc.inotify_init1; init1.argtypes = [ctypes.c_int]; init1.restype = ctypes.c_int
    addw = libc.inotify_add_watch; addw.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]; addw.restype = ctypes.c_int
    rmw = libc.inotify_rm_watch; rmw.argtypes = [ctypes.c_int, ctypes.c_int]; rmw.restype = ctypes.c_int
    fd = init1(0o4000 | 0o2000000)
    if fd < 0: raise OSError(ctypes.get_errno(), 'inotify_init1')
except Exception as e:
    out({'t': 'unavailable', 'err': str(e)}); sys.exit(0)
IN_MOVED_FROM, IN_MOVED_TO, IN_CREATE, IN_MOVE_SELF, IN_Q_OVERFLOW, IN_IGNORED, IN_ISDIR = 0x40, 0x80, 0x100, 0x800, 0x4000, 0x8000, 0x40000000
MASK = 0x2 | 0x4 | 0x40 | 0x80 | 0x100 | 0x200 | 0x400 | 0x800
FLAGS = 0x01000000 | 0x02000000
interest = set(spec['interest']); required = spec['required']; wf = spec.get('watchedFile')
wds = {}; byid = {}; moved = {}; remapped = set()
def absof(rel): return root if rel == '.' else os.path.join(root, *rel.split('/'))
def join(base, name): return name if base == '.' else base + '/' + name
def depth(rel): return -1 if rel == '.' else rel.count('/')
def skip(rel): return rel.rsplit('/', 1)[-1] in ('.git', 'node_modules') and rel not in interest
def dirid(rel):
    try: st = os.lstat(absof(rel))
    except OSError: return None
    return (st.st_dev, st.st_ino) if stat.S_ISDIR(st.st_mode) else None
def lnk(rel):
    try: return stat.S_ISLNK(os.lstat(absof(rel)).st_mode)
    except OSError: return False
def note(rel):
    if not wf: return
    try:
        with open(wf, 'a') as f: f.write(rel + '\n')
    except OSError: pass
def drop(w):
    v = wds.pop(w, None)
    if v is not None and byid.get(v[1]) == w: byid.pop(v[1], None)
    remapped.discard(w); rmw(fd, w)
def add(rel):
    if spec.get('failWatch'): return 'ENOSPC'
    wd = addw(fd, os.fsencode(absof(rel)), MASK | FLAGS)
    if wd < 0: return errno.errorcode.get(ctypes.get_errno(), 'EUNKNOWN')
    di = dirid(rel); old = wds.get(wd)
    if old is not None and byid.get(old[1]) == wd: byid.pop(old[1], None)
    wds[wd] = [rel, di]
    if di is not None: byid[di] = wd
    note(rel); return 'ok'
def watching(rel):
    di = dirid(rel); w = byid.get(di) if di is not None else None
    return w is not None and w in wds and wds[w][0] == rel
def attach(rel): return 'ok' if watching(rel) else add(rel)
def walk(rel, boot):
    try: names = sorted(os.listdir(absof(rel)))
    except OSError: return False
    for n in names:
        c = join(rel, n)
        if dirid(c) is None:
            if not boot and c in interest: out({'t': 'ev', 'rel': c, 'mask': IN_CREATE, 'scan': True, 'lnk': lnk(c)})
            continue
        if skip(c): continue
        r = attach(c)
        if c in interest:
            if boot and r not in ('ok', 'ENOENT', 'ENOTDIR'): out({'t': 'fail', 'err': r + ' ' + c}); sys.exit(2)
            if not boot: out({'t': 'ev', 'rel': c, 'mask': IN_CREATE | IN_ISDIR, 'add': r, 'scan': True})
        if r == 'ok': walk(c, boot)
    return True
def purge(w, base):
    for x, v in list(wds.items()):
        if x == w or ((v[0] == base or v[0].startswith(base + '/')) and dirid(v[0]) != v[1]): drop(x)
def remap(old, new):
    top = None
    for x, v in list(wds.items()):
        if v[0] != old and not v[0].startswith(old + '/'): continue
        np = new + v[0][len(old):]
        if v[1] is not None and dirid(np) == v[1]:
            v[0] = np; note(np)
            if np == new: top = x
        else: drop(x)
    return top
def sweep():
    for ck in list(moved): purge(None, moved.pop(ck))
for rel in sorted(required, key=depth):
    if watching(rel): continue
    r = add(rel)
    if r != 'ok': out({'t': 'fail', 'err': r + ' ' + rel}); sys.exit(2)
walk('.', True)
for rel in sorted(interest, key=depth):
    if dirid(rel) is None or watching(rel): continue
    r = add(rel)
    if r not in ('ok', 'ENOENT', 'ENOTDIR'): out({'t': 'fail', 'err': r + ' ' + rel}); sys.exit(2)
    if r == 'ok': walk(rel, True)
out({'t': 'ready'})
if spec.get('lagMs'): time.sleep(spec['lagMs'] / 1000.0)
stdin = sys.stdin.fileno(); asked = False
while True:
    rs = select.select([fd, stdin], [], [], 0 if asked else 0.05 if moved else None)[0]
    if stdin in rs:
        if not os.read(stdin, 4096): sys.exit(0)
        asked = True
    if fd not in rs:
        sweep()
        if asked: asked = False; out({'t': 'flushed'})
        continue
    try: data = os.read(fd, 65536)
    except BlockingIOError: continue
    i = 0
    while i + 16 <= len(data):
        wd, mask, cookie, ln = struct.unpack_from('iIII', data, i)
        name = data[i + 16:i + 16 + ln].split(b'\0', 1)[0]; i += 16 + ln
        if mask & IN_Q_OVERFLOW: out({'t': 'overflow'}); continue
        v = wds.get(wd)
        if v is None: continue
        base = v[0]
        if not name:
            if (mask & IN_MOVE_SELF) and wd in remapped: remapped.discard(wd)
            elif mask & (IN_MOVE_SELF | IN_IGNORED): purge(wd, base)
            out({'t': 'ev', 'rel': base, 'mask': mask, 'self': True}); continue
        rel = join(base, os.fsdecode(name)); ev = {'t': 'ev', 'rel': rel, 'mask': mask}
        if mask & IN_ISDIR:
            if mask & IN_MOVED_FROM: moved[cookie] = rel
            if mask & (IN_CREATE | IN_MOVED_TO):
                if mask & IN_MOVED_TO:
                    old = moved.pop(cookie, None)
                    top = remap(old, rel) if old is not None else None
                    if top is not None: remapped.add(top)
                    ev['trackedMove'] = top is not None
                r = 'skip' if skip(rel) else attach(rel)
                # 감시를 붙였어도 안을 읽기 전에 다시 사라졌으면 그 사이 안을 볼 수 없었다 — 관심 폴더는 실패(ENOENT)로 싣는다(CA3)
                if r == 'ok' and not walk(rel, False): r = 'ENOENT'
                if rel in interest: ev['add'] = r
                out(ev)
                continue
        elif (mask & (IN_CREATE | IN_MOVED_TO)) and rel in interest: ev['lnk'] = lnk(rel)
        out(ev)
`;
/**
 * 감시 프로세스 본문 — argv: 사본 폴더, 적중 파일, 준비 파일, 설정 JSON { missing: 삭제 예정 상대 경로[], guard: { 지킬 폴더 상대 경로: 'dev:ino' }, py?, mode?, watchedFile? }.
 * r7 GA3: Windows는 대소문자를 가리지 않으므로 경로를 소문자 키로 대조한다(GONE.MJS도 gone.mjs의 출현).
 * r7 GA4·GA7·GA9: 감시 등록이 하나라도 실패하면 READY 없이 끝낸다(2).
 * r7 GA5: 지킬 폴더(개별 대상의 상위 폴더 · 폴더 대상)가 이름 바뀜 · 삭제 사건을 받거나 dev:ino가 달라지면 적중이다 — 안의 형제 파일 생성 · 삭제는 아니다.
 * r7 GA6: 적중은 삭제 예정 경로와 그 하위만이다. 없던 상위 폴더가 새로 생기면 즉시 감시를 붙이고 그 안에 삭제 예정 경로가 이미 있는지 바로 본다.
 * 방식: Windows는 루트 재귀 감시 하나만 건다(하위 폴더에 핸들을 따로 열면 Windows가 그 상위 폴더의 이름 바꾸기를 EPERM으로 막는다).
 *  Linux는 python3 inotify 감시기이고, 그것을 쓸 수 없으면 조용히 내려가지 않고 linux_inotify_unavailable로 끝낸다(r2 CA2, Fail-Closed).
 *  macOS는 통지(FSEvents)가 딴 실을 거쳐 늦게 와 「밀린 사건을 다 봤다」고 답할 수 없으므로 macos_watch_unsupported로 끝낸다(Fail-Closed). 이 루프를 macOS에서 돌리는 곳은 없다.
 *  perdir(fs.watch 폴더별 감시)는 시험이 명시하거나 재귀 감시를 지원하지 않는 플랫폼에서만 쓴다 — .git · node_modules를 뺀 모든 실제 폴더에 붙이고(관심 밖 폴더의 실패는 무시 — CA7),
 *  붙일 때 안의 항목을 읽어 둔다. 사라지거나 다른 폴더로 바뀐 자리의 감시는 하위까지 닫고(r2 A1), 그 낡은 감시의 사건은 경로를 믿지 않는다.
 * r2 GA1·GA7·GA10: 재귀 · 폴더별 감시는 본 경로를 모두 seenPaths에 적어 두고, 삭제 예정 경로의 상위 폴더 r에 이름 바뀜 사건이 오면
 *  나머지 경로(rest)를 품었던 폴더 D(D/rest를 본 적 있음)가 지금 사라졌는지 본다 — 사라졌으면 D가 r 자리로 옮겨 온 것이므로 적중이다.
 * r2 GA3: 상위 폴더 자리에 생긴 일반 파일은 삭제 예정 경로를 품을 수 없으므로 통과하고, 심볼릭 링크 · 정션이면 적중이다.
 */
const MISSING_WATCH_SCRIPT = String.raw`const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const [dir, hitFile, readyFile, raw] = process.argv.slice(1); const cfg = JSON.parse(raw);
const win = process.platform === 'win32'; const key = (s) => (win ? s.toLowerCase() : s);
if (cfg.failWatch) fs.watch = () => { throw Object.assign(new Error('watch 자원 없음(시험 주입)'), { code: 'ENOSPC' }); };
const missing = new Map(cfg.missing.map((r) => [key(r), r]));
const guard = new Map(Object.entries(cfg.guard || {}).map(([r, id]) => [key(r), { rel: r, id }]));
let found = null;
const hit = (r) => { if (found !== null) return; found = r; try { fs.writeFileSync(hitFile, JSON.stringify({ rel: r })); } catch {} };
const fail = (e) => { try { fs.writeFileSync(hitFile + '.err', String((e && (e.code || e.message)) || e)); } catch {} process.exit(2); };
// 끝내기 물음: 부모가 cfg.askFile을 두면 밀린 사건을 다 본 뒤 cfg.ackFile로 답한다. 답에 적중을 실어 적중 파일을 못 썼어도(ENOSPC 등) 잃지 않고, 답을 못 쓰면 쓸 때까지 다시 쓴다.
// inotify는 감시기에 물어 flushed를 받고, fs.watch는 5ms 걸음 셋 동안 새 사건이 없으면 다 본 것이다(이미 난 사건은 다음 걸음 전에 닿는다).
let events = 0; let marked = 0; let still = 0; let asked = false; let flush = null; let drained = false; let acked = false;
const ack = () => { if (acked) return; try { fs.writeFileSync(cfg.ackFile, JSON.stringify({ rel: found })); acked = true; } catch {} };
const answer = () => {
  if (!asked) { if (!fs.existsSync(cfg.askFile)) return; asked = true; marked = events; if (flush) flush(); return; }
  if (!flush) { still = events === marked ? still + 1 : 0; marked = events; if (still >= 3) drained = true; }
  if (drained) ack();
};
const abs = (rel) => (rel === '.' ? dir : path.join(dir, ...rel.split('/')));
const lst = (rel) => { try { return fs.lstatSync(abs(rel)); } catch { return null; } };
const has = (rel) => !!lst(rel);
const isDir = (rel) => { const st = lst(rel); return !!st && st.isDirectory(); };
const idOf = (rel) => { try { const st = fs.lstatSync(abs(rel), { bigint: true }); return st.isDirectory() ? st.dev + ':' + st.ino : null; } catch { return null; } };
// r2 GA6: 시험용 감시 부착 확정 신호 — 감시를 붙인 상대 경로를 한 줄씩 적는다(루트 재귀 감시는 '**' 한 줄)
const note = (rel) => { if (!cfg.watchedFile) return; try { fs.appendFileSync(cfg.watchedFile, rel + '\n'); } catch {} };
// CA7: 관심 폴더 — 루트, 삭제 예정 경로의 상위 폴더 사슬과 그 경로 자체(upOf: 그 폴더가 품을 수 있는 삭제 예정 경로), 지킬 폴더와 그 부모
const interest = new Map([['.', '.']]); const upOf = new Map();
for (const [mk, rel] of missing) {
  interest.set(mk, rel); upOf.set(mk, rel);
  for (let p = path.posix.dirname(rel); p !== '.'; p = path.posix.dirname(p)) { interest.set(key(p), p); if (!upOf.has(key(p))) upOf.set(key(p), rel); }
}
for (const [k, g] of guard) { interest.set(k, g.rel); const pr = path.posix.dirname(g.rel); interest.set(key(pr), pr); }
const depth = (rel) => (rel === '.' ? -1 : rel.split('/').length);
const nearest = (rel) => { let p = path.posix.dirname(rel); while (p !== '.' && !isDir(p)) p = path.posix.dirname(p); return p; };
const required = [...new Set(['.', ...[...guard.values()].flatMap((g) => [g.rel, path.posix.dirname(g.rel)]), ...[...missing.values()].map(nearest)])].sort((a, b) => depth(a) - depth(b));
const requiredKeys = new Set(required.map(key));
let mode = 'recursive';
// r2 GA1·GA7·GA10: 재귀 · 폴더별 감시가 본 모든 경로(키)
const seenPaths = new Set();
const check = (r, type) => {
  const k = key(r);
  if (mode !== 'kernel') seenPaths.add(k);
  for (const [mk, rel] of missing) if (k === mk || k.startsWith(mk + '/')) return hit(rel);
  if (type !== 'rename') return;
  if (guard.has(k)) return hit(guard.get(k).rel);
  if (mode === 'kernel' || k === '.') return; // inotify는 mask · cookie로 직접 가른다(onKernel)
  const up = upOf.get(k); const st = up ? lst(r) : null;
  if (st && st.isSymbolicLink()) return hit(up); // GA3: 상위 폴더 자리의 링크 · 정션은 삭제 예정 경로를 다른 곳으로 잇는다
  for (const [mk, rel] of missing) {
    if (!mk.startsWith(k + '/')) continue;
    if (has(rel)) return hit(rel);
    const rest = '/' + mk.slice(k.length + 1);
    for (const sp of seenPaths) if (sp.length > rest.length && sp.endsWith(rest) && !isDir(sp.slice(0, sp.length - rest.length))) return hit(rel);
  }
};
const poll = () => {
  for (const [, rel] of missing) if (has(rel)) hit(rel);
  for (const [, g] of guard) if (idOf(g.rel) !== g.id) hit(g.rel);
};
// 사건을 잃었으면(커널 대기열 넘침 · 루트 감시 오류) 무엇이 생겼다 사라졌는지 보증할 수 없다
const lost = () => { for (const [, rel] of missing) return hit(rel); for (const [, g] of guard) return hit(g.rel); };
const watched = new Map();
// r2 A1: 그 자리(와 하위)의 감시 가운데 지금 디스크의 폴더와 dev:ino가 맞지 않는 것(사라짐 · 옮겨 나감 · 바뀜)을 닫는다
const unwatch = (k) => { for (const [wk, c] of [...watched]) if ((wk === k || wk.startsWith(k + '/')) && idOf(c.rel) !== c.id) { watched.delete(wk); try { c.w.close(); } catch {} } };
const skipDir = (rel) => { const n = path.posix.basename(rel); return (n === '.git' || n === 'node_modules') && !interest.has(key(rel)); };
let booting = true;
const attachFailed = (rel, e) => {
  const k = key(rel);
  if (booting) { if (requiredKeys.has(k) || (interest.has(k) && !(e && ['ENOENT', 'ENOTDIR'].includes(e.code)))) fail(e); return; }
  if (!interest.has(k)) return; // CA7: 관심 밖 폴더는 감시를 못 붙여도 조용히 넘어간다
  const up = upOf.get(k); if (up) hit(up); else poll(); // CA3: 새 관심 폴더에 감시를 못 붙였다 — 그 안을 볼 수 없었다
};
// 폴더별 감시: 그 폴더에 감시를 붙이고(dev:ino가 같으면 그대로), 안의 항목을 seenPaths에 적고, 하위 실제 폴더에도 붙인다
const attach = (rel) => {
  const k = key(rel); const id = idOf(rel); const cur = watched.get(k);
  if (!cur || cur.id !== id) {
    if (cur) unwatch(k);
    let w;
    try {
      if (!id) throw Object.assign(new Error('폴더가 아니다: ' + rel), { code: 'ENOENT' });
      w = fs.watch(abs(rel), (type, f) => seen(rel, type, f, w));
    } catch (e) { attachFailed(rel, e); return; }
    w.on('error', () => { const c = watched.get(k); if (c && c.w === w) watched.delete(k); try { w.close(); } catch {} if (guard.has(k)) hit(guard.get(k).rel); poll(); });
    watched.set(k, { w, id, rel }); note(rel);
  }
  let ents = []; try { ents = fs.readdirSync(abs(rel), { withFileTypes: true }); } catch {}
  for (const ent of ents) {
    const c = rel === '.' ? ent.name : rel + '/' + ent.name;
    seenPaths.add(key(c));
    if (ent.isDirectory() && !skipDir(c)) attach(c);
  }
};
// 시험 전용 lagMs: 첫 사건 처리를 늦춰 '감시를 붙이기 전에 생겼다 사라진 폴더'를 흔들림 없이 재현한다(닫히는 쪽으로만 작동)
let lagged = !cfg.lagMs;
const lag = () => { if (lagged) return; lagged = true; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, cfg.lagMs); };
const rel2 = (base, f) => path.posix.normalize(path.posix.join(base, String(f).replace(/\\/g, '/')));
function seen(base, type, f, w) {
  events++;
  lag();
  if (mode === 'perdir') {
    const bk = key(base); const c = watched.get(bk);
    const absF = f != null && (path.isAbsolute(String(f)) || /^\\\\[?.]\\/.test(String(f)));
    if (!c || c.w !== w || absF || idOf(base) !== c.id) {
      // 낡은 감시: 이 폴더가 사라졌거나 옮겨 나갔다 — 사건 이름은 더는 base 아래가 아니다. 지운 폴더의 마지막 사건일 수 있어 삭제 예정 경로의 직접 출몰만 본다
      if (c && c.w === w) unwatch(bk); else { try { w.close(); } catch {} }
      if (f != null && !absF) { const k = key(rel2(base, f)); for (const [mk, rel] of missing) if (k === mk || k.startsWith(mk + '/')) { hit(rel); break; } }
      poll(); return;
    }
  }
  if (f == null) { poll(); return; }
  const r = rel2(base, f);
  check(r, type);
  const k = key(r);
  if (mode === 'perdir' && type === 'rename' && k !== '.') {
    unwatch(k); // r2 A1: 사라졌거나 바뀐 폴더와 그 하위의 낡은 감시를 닫는다
    const st = lst(r);
    if (st && st.isDirectory() && !skipDir(r)) attach(r);
  }
  poll();
}
const IN = { MOVED_FROM: 0x40, MOVED_TO: 0x80, CREATE: 0x100, DELETE: 0x200, DELETE_SELF: 0x400, MOVE_SELF: 0x800, IGNORED: 0x8000, ISDIR: 0x40000000 };
const onKernel = (e) => {
  if (e.t === 'overflow') { lost(); return; }
  if (e.t !== 'ev') return;
  const r = e.rel; const k = key(r); const m = e.mask;
  if (e.self) { if ((m & (IN.DELETE_SELF | IN.MOVE_SELF | IN.IGNORED)) && guard.has(k)) hit(guard.get(k).rel); poll(); return; }
  check(r, m & (IN.CREATE | IN.MOVED_TO | IN.MOVED_FROM | IN.DELETE) ? 'rename' : 'change');
  const up = k !== '.' ? upOf.get(k) : null;
  if (up && (m & (IN.MOVED_TO | IN.CREATE))) {
    const st = lst(r);
    // r2 GA3: 폴더가 아닌 것 — 링크일 때만 적중(일반 파일 gen은 삭제 예정 경로를 품을 수 없다. 만들자마자 지워 lstat이 없어도 통과)
    if (!(m & IN.ISDIR)) { if (e.lnk || (st && st.isSymbolicLink())) return hit(up); }
    // r2 GA2: 사본 밖 · 지켜보지 않던 곳에서 옮겨 온 폴더나 감시를 못 붙인 폴더는 안을 볼 수 없었다. 지켜보던 폴더의 이동은 바뀐 경로로 이어지는 하위 사건에 맡긴다
    else if (m & IN.MOVED_TO) { if (!e.trackedMove || e.add !== 'ok') return hit(up); }
    // GA4·CA2: IN_CREATE는 빈 폴더 생성 — 감시기가 그 자리에서 감시를 붙였다. 못 붙였으면(ENOENT 포함) 안을 볼 수 없었으므로 적중(CA3)
    else if (e.add !== 'ok') return hit(up);
  }
  poll();
};
const finishSetup = () => { booting = false; setInterval(() => { poll(); answer(); }, 5); poll(); fs.writeFileSync(readyFile, 'READY'); process.stdout.write('READY\n'); };
const startPerDir = () => {
  mode = 'perdir';
  attach('.');
  for (const rel of required) if (!watched.has(key(rel))) attach(rel);
  for (const rel of interest.values()) if (isDir(rel) && !watched.has(key(rel))) attach(rel);
  finishSetup();
};
const startKernel = () => {
  mode = 'kernel';
  let phase = 'starting'; let buf = '';
  // r2 CA2: 커널 감시기를 쓸 수 없으면(python3 없음 · inotify 없음 · READY 전 종료) 폴더별 감시로 조용히 내려가지 않고 시험하지 않는다
  const unavailable = () => { if (phase !== 'starting') return; phase = 'failed'; fail('linux_inotify_unavailable'); };
  let py;
  try { py = spawn('python3', ['-I', '-c', cfg.py, dir, JSON.stringify({ interest: [...interest.values()], required, failWatch: !!cfg.failWatch, lagMs: cfg.lagMs || 0, watchedFile: cfg.watchedFile || null })], { stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return unavailable(); }
  py.on('error', () => (phase === 'starting' ? unavailable() : fail('inotify_helper_error')));
  py.on('close', (code) => { if (phase === 'kernel') fail('inotify_helper_exit_' + code); else unavailable(); }); // stdout을 다 읽은 뒤에 온다
  py.stdout.setEncoding('utf8').on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1); let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.t === 'ready' && phase === 'starting') { phase = 'kernel'; flush = () => py.stdin.write('flush\n'); finishSetup(); }
      else if (e.t === 'flushed') { drained = true; ack(); }
      else if (e.t === 'fail') fail(e.err);
      else if (e.t === 'unavailable') unavailable();
      else if (phase === 'kernel') onKernel(e);
    }
  });
};
if (process.platform === 'darwin') fail('macos_watch_unsupported');
else if (cfg.mode === 'perdir') startPerDir();
else if (process.platform === 'linux') { if (cfg.py) startKernel(); else fail('linux_inotify_unavailable'); }
else if (!win) startPerDir();
else {
  let rw = null;
  try { rw = fs.watch(dir, { recursive: true }, (type, f) => seen('.', type, f)); }
  catch (e) { if (e.code !== 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM') fail(e); mode = 'perdir'; }
  if (mode === 'perdir') startPerDir();
  else { rw.on('error', () => { lost(); poll(); }); note('**'); finishSetup(); }
}`;
/**
 * 사본 밖(형제 파일)에 적중 · 준비 파일을 두어 시험이 지우거나 위조할 수 없게 한다. 준비될 때까지 동기로 기다리고, 못 띄우거나 감시 등록에 실패하면 시험하지 않는다(Fail-Closed).
 * missing: 삭제 예정 상대 경로, guard: 지킬 폴더 상대 경로 → 'dev:ino'. opts.failWatch는 시험용 감시 등록 실패 주입이다(닫히는 쪽으로만 작동).
 * opts.lagMs는 시험 전용 사건 처리 지연, opts.answerMs는 시험 전용 답 한도(둘 다 닫히는 쪽으로만 작동), opts.mode === 'perdir'은 시험 전용으로 fs.watch 폴더별 감시를 어느 OS에서든 그대로 돌려 본다.
 * r2 GA6: opts.watchedFile을 주면 감시를 붙인 상대 경로를 그 파일에 한 줄씩 적는다(루트 재귀 감시는 '**') — 시험이 고정 대기 대신 부착을 확인한다.
 * finish(): 늦게 닿는 파일 통지를 위해 120ms 기다린 뒤, 감시에게 밀린 사건을 다 봤는지 묻고 답을 받아 끝낸다. 적중 경로(없으면 null)를 돌려준다.
 *  시간만 재던 때는 CPU 100%인 PC에서 감시가 120ms 안에 차례를 못 얻어, 이미 난 사건을 놓치고 「적중 없음」으로 통과했다(12-19). 10초 안에 답이 없으면 시험을 믿지 않는다(Fail-Closed).
 *  기한은 기다리는 한도다. 와 있는 답은 늦었어도 밀린 사건을 다 본 답이므로 그대로 쓴다.
 */
function startMissingWatcher(execDir, missing, guard = {}, opts = {}) {
  const hitFile = `${execDir}.loop-watch-hit.json`; const readyFile = `${execDir}.loop-watch-ready`; const errFile = `${hitFile}.err`;
  const askFile = `${execDir}.loop-watch-ask`; const ackFile = `${execDir}.loop-watch-ack`; const sides = [hitFile, readyFile, errFile, askFile, ackFile];
  for (const f of sides) fs.rmSync(f, { force: true });
  if (opts.watchedFile) fs.rmSync(opts.watchedFile, { force: true });
  const env = { ...process.env }; delete env.NODE_OPTIONS;
  const cfg = JSON.stringify({ missing, guard, askFile, ackFile, ...(opts.failWatch ? { failWatch: true } : {}), ...(opts.mode === 'perdir' ? { mode: 'perdir' } : {}), ...(opts.lagMs ? { lagMs: Number(opts.lagMs) } : {}), ...(opts.watchedFile ? { watchedFile: path.resolve(String(opts.watchedFile)) } : {}), ...(process.platform === 'linux' ? { py: INOTIFY_WATCH_PY } : {}) });
  const child = spawn(process.execPath, ['-e', MISSING_WATCH_SCRIPT, execDir, hitFile, readyFile, cfg], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true, env });
  child.unref();
  const deadline = Date.now() + 5000;
  // 리눅스에서 끝난 자식은 부모의 이벤트 루프가 거둘 때까지 좀비(Z)로 남아 신호 0에 답한다. 이 함수는 그 루프를 멈춘 채 기다리므로 /proc로 가린다
  const zombie = () => { try { return process.platform === 'linux' && /\) [ZX] /.test(fs.readFileSync(`/proc/${child.pid}/stat`, 'latin1')); } catch { return false; } };
  const alive = () => { try { process.kill(child.pid, 0); } catch { return false; } return !zombie(); };
  while (!fs.existsSync(readyFile) && !fs.existsSync(errFile) && Date.now() < deadline) sleepSync(10);
  let stopped = false;
  const kill = () => {
    if (stopped) return; stopped = true;
    try { child.kill(); } catch { /* 이미 끝남 */ }
    for (const end = Date.now() + 2000; Date.now() < end && alive(); sleepSync(10));
  };
  // 어느 길로 끝나도 곁 파일을 모두 지운다. 못 지워도(다른 프로그램이 잡은 때 등) 판정은 바뀌지 않는다 — 다음 감시가 시작할 때 다시 지우고, 그때도 못 지우면 시작하지 않는다
  const stop = () => { kill(); for (const f of sides) try { fs.rmSync(f, { force: true }); } catch { /* 위 설명 */ } };
  const errText = () => { try { return fs.readFileSync(errFile, 'utf8').slice(0, 200); } catch { return null; } };
  if (!fs.existsSync(readyFile) || fs.existsSync(errFile)) {
    const error = errText(); stop();
    throw new LoopExit(EXIT.SCOPE, 'missing_watch_unavailable', { execDir: path.basename(execDir), missing: missing.slice(0, 20), guard: Object.keys(guard).slice(0, 20), error });
  }
  const finish = () => {
    sleepSync(120);
    let ans = null; let failed = null;
    const answered = () => { try { ans = JSON.parse(fs.readFileSync(ackFile, 'utf8')); } catch { /* 아직 없거나 쓰는 중 */ } return !!ans; };
    try { fs.writeFileSync(askFile, 'ASK'); } catch (e) { failed = `ask_failed ${e.code || e.message}`; }
    for (const end = Date.now() + (opts.answerMs || 10000); !failed && !answered() && alive() && Date.now() < end; sleepSync(5));
    const died = !alive(); // 감시가 시험 중에 죽었거나 답하지 못했으면 사건 수집을 보증할 수 없다
    kill();
    let rel = ans && ans.rel;
    if (!rel) try { rel = JSON.parse(fs.readFileSync(hitFile, 'utf8')).rel; } catch { /* 적중 없음 */ }
    const error = errText(); stop();
    if (!rel && (died || !ans)) throw new LoopExit(EXIT.SCOPE, 'missing_watch_unavailable', { execDir: path.basename(execDir), missing: missing.slice(0, 20), reason: died ? 'watcher_died' : failed || 'watcher_late', error });
    return rel;
  };
  return { finish, stop, pid: child.pid };
}

module.exports = {
  targetStateMap, sanctuaryStateMap, repoDirtyMap, diffStateMaps, listFiles, isTestFile,
  isRunnableTest, RUNNABLE_TEST, lineDelta, diffTrees, copyInto, copyWithBaseHashes, snapshot,
  freezeSnapshot, planFrozenChanges, startMissingWatcher, copyTree, enforceScope,
  enforcePatchLimits,
};
