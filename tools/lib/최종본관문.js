'use strict';
// ⑳ 최종본 검사(11-13) — 다 만든 영상 하나에서 사람 굳음 · 같은 판 잘라 붙임 · 같은 장면 반복 · 끝 3초를 잰다(tools/최종본검사.py).
// 왜: 11-13 유호님 「실수한것들이나 검수에서 지적받은부분들 다음에 참고해서 더 효율적으로 제작할수있게 어느정도 반영되고있어 ?」 → 「응, 고쳐」.
//   B38 v10 → B39 v10 → B39 v16 → 메일비서 v12까지 이 지적들이 편마다 마지막 컷 전수 검수에서야 잡혔다(검사가 받은 판 · 틀 2 컷표만 봐서
//   옛 컷표 · 컷표 없는 SNS 편과 편집에서 잘라 키운 컷에 닿지 않았다).
// 누구에게: 사람이 나오는 재연 · 진행자 편 — 브랜드 synkbrief · yuhobuilds, 또는 준비.json 「사람편」: true. 슬롯이 FINAL_FROM 뒤인 편만(나간 편은 묻지 않는다).
// 등급: 실사 재연(synkbrief · 「사람편」)의 굳음 · 같은판은 고칠 것(점검표 26 · 50 — 제작 절차 3단계의 큰 흠 목록), 그 밖은 확인할 것.
//   yuhobuilds는 펠트 캐릭터 · 화면 캡처를 일부러 멈추거나 당겨 보여 주는 컷이 많아(Y41 실측 — 굳음 여섯이 모두 멈춘 캡처) 모두 확인할 것.
//   같은판의 고칠 것은 11-12 B39 v10 컷 전수의 기준(같은 판을 배율 · 자리만 바꿔 이음 — 컷인 · 다시 짠 구도 모두)을 따른다. 11-11 B38 v14는 이 기준을
//   느슨하게 봐 같은 판 이음 열한 곳을 통과시켰다(이 도구가 11-13에 찾음).
//   일부러 둔 자리는 준비.json 「최종본판단」: {"같은판@5.5": "까닭", "굳음": "까닭(편 전체)"} — 고칠 것이 확인할 것으로 내려가고 까닭이 같이 적힌다.
//   조용구간(가운데 10초 넘게 조용함, 11-15 흠 장부 설계 3단계)은 모든 브랜드 · 「사람편」에서 확인할 것이다 — HARD에 넣지 않는다. 고칠 것이 되면
//   작업실 등록이 막혀 게시가 더 빈다(11-15 「작은 흠은 올리기」). 시험: tests/최종본관문.test.js 「조용구간」.
//   화면멈춤(화면 전체가 2초 넘게 그대로, 11-16 흠 장부 「멈춘 화면」)도 같은 까닭으로 어디서나 확인할 것이다.
//   첫머리굳음(컷 첫 0.25초가 굳은 채로 시작, 11-18 서울로 1:48 · 점검표 26)도 어디서나 확인할 것이다 — SNS 최종본 23편에서 헛걸림이 그래픽 카드 한 곳이었다.
// 잰 값은 게시/최종본검사.json에 영상 바이트 · 수정 시각과 함께 둔다 — 같은 영상이면 다시 재지 않는다(한 편 2~4분).
const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { FIX, LOOK } = require('./게시글규칙.js');
const 묶음 = require('./게시묶음.js');
const 예외 = require('./예외판단.js');   // 「최종본판단」과 통합 칸 「판단.최종본」(12-04)

const FINAL_FROM = '2026-11-14';
const BRANDS = new Set(['synkbrief', 'yuhobuilds']);
const HARD = new Set(['굳음', '같은판']);
const TOOL = path.join(__dirname, '..', '최종본검사.py');
const MOTION = path.join(__dirname, '..', '..', 'docs', '마케팅', 'PULSE_포트폴리오_제작준비_20261012', '시댄스무제한', '사람움직임.py');
const HOW = {
  굳음: '사람이 숨 · 눈 · 시선 · 손으로 살아 있는 판으로 바꾸거나 그 구간을 줄인다(점검표 26 — 굳은 판을 다시 굽는 지시문에는 ACTION 박자)',
  구간굳음: '멎은 뒤 절반을 잘라 내거나 움직이는 판으로 바꾼다(점검표 26)',
  같은판: '한 판으로 두거나, 듣는 사람 · 손 컷을 끼워 각도를 바꾼다 — 같은 판을 배율만 바꿔 이으면 관객에겐 같은 장면이 튄다(점검표 50)',
  같은구도: '한 판으로 잇거나 다른 각도를 끼운다(점검표 50)',
  되풀이: '나중 컷을 다른 각도 · 다른 판으로 바꾼다 — 같은 그림이 두 번 나오면 「똑같은 장면이 반복」으로 읽힌다(점검표 50 · 11-12 서울로)',
  끝소리: '끝 3초에 소리 한 방(사건 소리 · 음악 마지막 박)을 둔다 — 방 소리만 남으면 끝이 맹하다(점검표 2)',
  끝화소: '끝 근접은 잘라 키우지 말고 근접으로 굽는다(점검표 48 · 2)',
  조용구간: '그 구간에 말(해설 · 대사)이나 사건 소리를 두거나 구간을 줄인다 — 화면 글만 읽히는 긴 구간은 폰 스피커로 비어 들린다. 일부러 둔 정적이면 그대로 둔다',
  화면멈춤: '그 사이에 박마다 바뀌는 것(다음 글 · 표시 · 숫자 · 손짓)을 하나씩 넣거나 멈춘 칸을 2초 안으로 줄인다 — 말이 이어져도 화면이 서 있으면 가장 심심한 구간이 된다. 글을 읽으라고 일부러 세운 판이면 그대로 둔다',
  첫머리굳음: '그 컷의 원본 시작을 사람 · 탈것이 제 빠르기가 된 뒤로 옮기고(원본 여유 안에서), 첫머리를 미는 창은 ease 대신 고른 빠르기로 민다(점검표 26 · 서울로 편집_감동.py 「옆흐름」). 그래픽 카드처럼 일부러 세웠다가 움직이는 판이면 그대로 둔다',
  말넘김: '앞 컷의 말끝을 듣고 전환 시각을 확인한다. 의도한 전환이면 준비.json 남은위험에 까닭을 적는다',
};

// 관문에 드는 편인가 — 슬롯이나 판 시각 가운데 하나라도 FINAL_FROM 뒤면(슬롯은 그대로 두고 판 시각만 옮긴 편도 — Fable 검수 12)
function inWindow(prep, from) {
  if (String(prep.슬롯 || '') >= from) return true;
  return [].concat(prep.판 || []).some((p) => p && String(p.시각 || '').slice(0, 10) >= from);
}

function applies(prep) {
  if (!(BRANDS.has(prep.브랜드) || prep.사람편 === true)) return false;
  return inWindow(prep, FINAL_FROM);
}

/// 오류 글은 확인할 것 줄(final-cut-failed)로 게시 묶음 · 판에 남는다. 이 PC 사용자 폴더가 든 절대 경로는 파일 이름만 남기고 가린다(GA8 · CA1 · Fable P1).
//   최종본검사.py의 mask_paths와 같은 규칙 — 가운데 마디는 공백을 품을 수 있고(C:\Users\홍 길동\…), 마지막 구분자 뒤 공백 없는 조각까지를 경로로 본다.
//   마디는 줄끝 · 닫는 괄호 · 쉼표 · 쌍반점 · 큰따옴표 · Windows 이름에 못 쓰는 글자(: < > | * ?)와 공백 뒤 다음 경로 머리를 넘지 않는다.
const PATH_HEAD = String.raw`(?:(?<!\w)[A-Za-z]:[\\/]|\\{2,}(?=[^\\\s])|(?<![\w.:/])/(?:Users|home|tmp|var|private|root|mnt|media|Volumes|opt|srv|run|data|workspace|github)/)`;
const SEG_CHAR = String.raw`(?:(?!\s+${PATH_HEAD})[^\\/\r\n"),;:<>|*?])`;
const QUOTED_PATHS = [new RegExp(String.raw`(")(${PATH_HEAD}[^"\r\n]*)"`, 'g'), new RegExp(String.raw`(')(${PATH_HEAD}[^'\r\n]*)'`, 'g')];
const BARE_PATH = new RegExp(String.raw`${PATH_HEAD}(?:${SEG_CHAR}*[\\/])*[^\s\\/"),;:<>|*?]*`, 'g');
function pathTail(p) {
  const parts = String(p).split(/[\\/]+/).filter(Boolean);
  return '<경로>' + (parts.length > 1 ? '/' + parts[parts.length - 1] : '');
}
function maskPaths(text) {
  let out = String(text ?? '');
  for (const re of QUOTED_PATHS) out = out.replace(re, (_, q, p) => q + pathTail(p) + q);
  return out.replace(BARE_PATH, (m) => {
    const kept = m.replace(/['\]}]+$/, '');   // 짝 잃은 닫는 따옴표 · 괄호는 경로 밖으로 돌려준다
    return pathTail(kept) + m.slice(kept.length);
  });
}

const runtimeFiles = Symbol('VAD files');
const runtimePrefix = 'SYNK_VAD_CACHE_INPUTS=';

function runTool(file, stampOnly = false) {
  const py = process.env.SYNK_PYTHON || 'python';
  // 검사이력은 올리기 전 검사가 이 결과까지 한 줄로 남긴다 — 여기서 부른 최종본 검사는 따로 줄을 쓰지 않게 끈다(흠 장부 설계 1단계)
  const flag = stampOnly ? '--말입력지문' : '--json';
  const r = childProcess.spawnSync(py, ['-I', '-X', 'utf8', TOOL, file, flag], { encoding: 'utf8', windowsHide: true, timeout: stampOnly ? 60000 : 30 * 60 * 1000, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_VAD_CACHE_INPUTS: '1' } });
  if (r.error) throw Error(maskPaths(r.error.message || r.error.code || 'spawn 실패'));   // 「spawnSync <사용자 폴더>/python.exe ENOENT」 — 경로는 가린다
  const errors = (r.stderr || '').trim().split(/\r?\n/);
  const runtime = errors.find((l) => l.startsWith(runtimePrefix));
  let files;
  try { if (runtime) files = JSON.parse(runtime.slice(runtimePrefix.length)); } catch { /* 로컬 캐시만 건너뛴다. */ }
  if (stampOnly) return { 말입력지문: r.status === 0 ? r.stdout.trim() : null, [runtimeFiles]: files };
  const line = String(r.stdout || '').trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop();
  if (!line) throw Error(maskPaths(errors.filter((l) => !l.startsWith(runtimePrefix)).pop() || `끝 코드 ${r.status}`));
  const j = JSON.parse(line);
  if (j.오류) throw Error(maskPaths(j.오류));
  j[runtimeFiles] = files;
  return j;   // 「못잼」(항목 몇이 죽음)이 있어도 잰 것은 쓴다
}

// 도구 판 — 측정 코드가 바뀌면 같은 영상도 다시 잰다(Fable 검수 10)
let toolStamp = null;
function stamp() {
  if (toolStamp) return toolStamp;
  const h = crypto.createHash('sha1');
  for (const f of [TOOL, process.env.SYNK_MOTION_PY || MOTION]) { try { h.update(fs.readFileSync(f)); } catch { h.update('없음'); } }
  toolStamp = h.digest('hex').slice(0, 12);
  return toolStamp;
}

function cacheKey(bundle, file) { return 묶음.rel(bundle, file) || path.basename(file); }   // 폴더만 다른 같은 이름 둘이 서로 덮지 않게(Fable 검수 9)

function digest(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function fileStat(file) {
  const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  return stat ? [stat.size, stat.mtimeNs, stat.ctimeNs, stat.ino].map(String) : null;
}

function speechInputs(file) {
  try {
    const { dir, name } = path.parse(file);
    // 최종본검사.py의 transcript_timing이 찾는 순서와 같다.
    const candidates = [path.join(dir, name + '.words.json'), file + '.words.json', path.join(dir, 'final-asr.json')];
    if (path.basename(dir) === 'out') candidates.push(path.join(dir, '..', 'final-asr.json'));
    return digest([fileStat(file), candidates.map(fileStat), process.env.SYNK_말시각 || '',
      process.env.SYNK_PYTHON || 'python', process.env.PATH, process.env.PATHEXT]);
  } catch { return null; }
}

// 공개 검사 기록에는 Python 설치 경로를 쓰지 않는다. 이 PC에서 확인한 파일 상태만 로컬 캐시에 둔다.
// 폴더는 options.cacheDir 또는 SYNK_최종본관문캐시로 바꿀 수 있다 — 시험이 저장소 .tmp/최종본검사캐시에 관측 파일을 쌓지 않게(GB7 · CB1).
const DEFAULT_CACHE_DIR = path.join(__dirname, '..', '..', '.tmp', '최종본검사캐시');
function cacheDirOf(cacheDir) { return cacheDir || process.env.SYNK_최종본관문캐시 || DEFAULT_CACHE_DIR; }
function observationFile(file, cacheDir) {
  return path.join(cacheDirOf(cacheDir), '말입력-' + digest(path.resolve(file)) + '.json');
}

// 측정 전후로 견줄 입력 지문 — 영상 상태(크기 · 수정 시각) · 바이트 SHA-256 · 전사 후보와 실행 환경(speechInputs). 못 읽으면 null(바뀐 것으로 본다)
function sha256File(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(1 << 20);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
// 영상 한 판의 스냅샷 — 크기 · 수정 시각 · 바이트 SHA-256(해시하는 동안 바뀌면 null). 기록에는 측정 직전에 찍은 이 스냅샷만 쓴다(GA4)
function snapshot(file) {
  try {
    const stat = fs.statSync(file);
    const before = fileStat(file);
    const sha256 = sha256File(file);
    const after = fileStat(file);
    if (!before || JSON.stringify(before) !== JSON.stringify(after)) return null;
    return { size: stat.size, mtimeMs: stat.mtimeMs, sha256, stat: before };
  } catch { return null; }
}
function sameSnapshot(file, snap) {
  const now = snapshot(file);
  return Boolean(now && snap && now.sha256 === snap.sha256 && JSON.stringify(now.stat) === JSON.stringify(snap.stat));
}
function fingerprintOf(snap, inputs) {
  return snap && inputs ? digest([snap.stat, snap.sha256, inputs]) : null;
}
function inputFingerprint(file) {
  try {
    const inputs = speechInputs(file);
    return fingerprintOf(snapshot(file), inputs);
  } catch { return null; }
}

// snap: 측정 직전 영상 스냅샷 — 주면 관측 기록의 영상 상태를 지금 다시 stat하지 않고 그 값으로 쓴다(새 렌더 상태에 옛 지문을 묶지 않게, GA4)
function observe(file, result, inputs, cacheDir, snap = null) {
  const files = process.env.SYNK_말시각 === '끔' ? [] : result[runtimeFiles];
  if (!inputs || !Array.isArray(files) || !result.말입력지문 || speechInputs(file) !== inputs) return;
  if (snap && JSON.stringify(fileStat(file)) !== JSON.stringify(snap.stat)) return;
  try {
    const paths = files.map(([name]) => name);
    const stats = paths.map(fileStat);
    if (files.some(([, size, mtime], i) => stats[i]?.[0] !== size || stats[i]?.[1] !== mtime)) return;
    const state = { stamp: result.말입력지문, inputs, video: digest(snap ? snap.stat : fileStat(file)), files: paths, runtime: digest(stats) };
    const dest = observationFile(file, cacheDir);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(state));
  } catch { /* 로컬 상태를 기록할 수 없으면 다음에는 Python에서 지문을 확인한다. */ }
}

function cached(cacheFile, key, file, inputs, save, cacheDir) {
  try {
    const stat = fs.statSync(file);
    const row = JSON.parse(fs.readFileSync(cacheFile, 'utf8'))[key];
    if (row && row.바이트 === stat.size && row.수정 === new Date(stat.mtimeMs).toISOString() && row.도구 === stamp()
      && (!row.sha256 || row.sha256 === sha256File(file))) {   // 크기 · 수정 시각이 같은 다른 렌더도 옛 결과로 읽지 않는다(GA4)
      if (row.결과.말입력지문) {
        let previous;
        try { previous = JSON.parse(fs.readFileSync(observationFile(file, cacheDir), 'utf8')); } catch { /* 처음 또는 다른 PC */ }
        if (previous?.stamp === row.결과.말입력지문) {
          if (previous.video !== digest(fileStat(file))) return null;
          if (inputs && previous.inputs === inputs && previous.runtime === digest(previous.files.map(fileStat))) return row.결과;
        }
        // 후보 파일이 바뀌어도 실제로 선택한 낱말과 모델이 같으면 측정 결과를 그대로 쓴다.
        const current = runTool(file, true);
        if (current.말입력지문 !== row.결과.말입력지문 || speechInputs(file) !== inputs) return null;
        if (save) observe(file, current, inputs, cacheDir);
      }
      return row.결과;
    }
  } catch { /* 없다 */ }
  return null;
}

/// 게시/최종본검사.json 전체를 읽는다 — 없으면 {}. 있는데 JSON이 깨졌으면 원본을 「최종본검사.json.corrupt-<시각>」으로 옆에 복사해 두고 {}에서 새로 쓴다.
//   조용히 {}로 덮으면 다른 영상 줄과 「처음」(앞서 띄운 경고의 증거)이 사라진다(Fable P1). 복사를 못 하면 던져 쓰지 않게 한다(write-error)
function readCacheAll(cacheFile) {
  let text;
  try { text = fs.readFileSync(cacheFile, 'utf8'); } catch (error) {
    if (error && error.code === 'ENOENT') return {};
    throw error;
  }
  try {
    const all = JSON.parse(text);
    if (all && typeof all === 'object' && !Array.isArray(all)) return all;
  } catch { /* 아래에서 옆으로 둔다 */ }
  const stampText = new Date().toISOString().replace(/[:.]/g, '-');
  let backup = `${cacheFile}.corrupt-${stampText}`;
  for (let k = 1; fs.existsSync(backup); k++) backup = `${cacheFile}.corrupt-${stampText}-${k}`;
  fs.copyFileSync(cacheFile, backup, fs.constants.COPYFILE_EXCL);
  return {};
}

function pause(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

// 같은 폴더 임시 파일에 쓰고 rename으로 바꾼다 — 쓰다 멈춰도 잘린 JSON이 남지 않는다. Windows에서 다른 프로세스가 잠깐 잡고 있으면 짧게 다시 한다
function writeCacheAtomic(cacheFile, text) {
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  const tmp = `${cacheFile}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`;
  // 쓰는 도중 ENOSPC 같은 오류가 나도 잘린 임시 파일을 게시/에 남기지 않는다(GA5 · CA3)
  try { fs.writeFileSync(tmp, text); } catch (error) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 이미 없다 */ }
    throw error;
  }
  for (let attempt = 0; ; attempt++) {
    try { fs.renameSync(tmp, cacheFile); return; } catch (error) {
      if (attempt < 5 && ['EPERM', 'EBUSY', 'EACCES'].includes(error && error.code)) { pause(20 * (attempt + 1)); continue; }
      try { fs.unlinkSync(tmp); } catch { /* 이미 없다 */ }
      throw error;
    }
  }
}

// 같은 편 폴더의 기록을 여러 관문 프로세스가 함께 고칠 때 읽기 → 고치기 → 쓰기를 OS 커널 배타 잠금으로 한 줄로 세운다(GA1 · GA3 · GA5).
//   SQLite BEGIN EXCLUSIVE(Windows LockFileEx · POSIX fcntl)는 살아 있는 세션의 잠금을 빼앗을 수 없고, 프로세스가 죽으면 OS가 곧바로 푼다.
//   잠금 파일(.최종본검사.json.lock.sqlite)은 지우지 않아 오래된 잠금 회수 경합이나 inode 엇갈림이 없다. ROLLBACK으로 0바이트를 유지한다.
const LOCK_WAIT_MS = 5000;
const activeCacheLocks = new Set();
const lockBusy = (e) => e?.errcode === 5 || e?.errcode === 6 || /database(?: table)? is locked|busy/i.test(e?.message ?? '');
function cacheLockPath(cacheFile) {
  return path.join(path.dirname(cacheFile), `.${path.basename(cacheFile)}.lock.sqlite`);
}
function cacheLockKey(lockFile) {
  const dir = path.dirname(path.resolve(lockFile));
  let realDir = dir;
  try { realDir = fs.realpathSync.native(dir); } catch { /* 그대로 둔다 */ }
  const key = path.join(realDir, path.basename(lockFile));
  return process.platform === 'win32' ? key.toLowerCase() : key;
}
function tryCacheLock(lockFile) {
  let db = null;
  try {
    db = new DatabaseSync(lockFile);
    db.exec('PRAGMA busy_timeout = 0');
    db.exec('BEGIN EXCLUSIVE');
    // SQLite가 쓰기 권한 부족으로 읽기 전용 폴백 열기를 했으면 여기서 즉시 SQLITE_READONLY로 막는다(GA4 — 무한 대기 없이 호출자에게 전달)
    db.exec('PRAGMA user_version = 0');
    return db;
  } catch (error) {
    try { db?.close(); } catch { /* 원래 오류를 가리지 않는다 */ }
    if (lockBusy(error)) return null;
    throw error;
  }
}
function withCacheLock(cacheFile, fn) {
  const lockFile = cacheLockPath(cacheFile);
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const lockKey = cacheLockKey(lockFile);
  if (activeCacheLocks.has(lockKey)) throw Object.assign(new Error('같은 프로세스 안에서 기록 잠금을 겹쳐 잡았다'), { code: 'ELOCK' });
  activeCacheLocks.add(lockKey);
  const deadline = Date.now() + LOCK_WAIT_MS;
  let db = null;
  try {
    while (!(db = tryCacheLock(lockFile))) {
      if (Date.now() >= deadline) throw Object.assign(new Error(`기록 잠금을 ${LOCK_WAIT_MS}ms 안에 못 잡았다(SQLITE_BUSY)`), { code: 'ELOCK' });
      pause(25);
    }
    return fn();
  } finally {
    if (db) {
      try { db.exec('ROLLBACK'); } catch { /* 닫으면 풀린다 */ }
      try { db.close(); } catch { /* 이미 닫혔다 */ }
    }
    activeCacheLocks.delete(lockKey);
  }
}

// snap: 측정 직전에 찍은 영상 스냅샷(snapshot) · inputs: 그때의 speechInputs. 기록에는 snap만 쓰고 지금 파일을 다시 stat하지 않는다(GA4).
// 돌려주는 값: { status: 'saved' } · { status: 'changed' }(쓰기 직전이나 직후에 영상이나 전사 입력이 snap · inputs와 다름 — 그 결과는 버리고 다시 잰다, GA7 · CA4.
//   쓰는 도중에 바뀌었으면 방금 쓴 줄을 직전 상태로 되돌려 구판 결과가 다음 호출의 기록 · 「처음」에 남지 않게 한다)
//   · { status: 'write-error', error }(잠금 · 읽기 · 쓰기 IO 실패 — 판정은 그대로 쓰고 확인할 것 한 줄만 붙인다)
// 읽기 → 직전 대조 → 쓰기 → 직후 대조 → (바뀌었으면) 되돌리기까지 한 번의 OS 배타 잠금 안에서 끝낸다(GA1 · GA3 · GA5).
//   잠금을 풀기 전에 되돌리므로 다른 프로세스가 구판 줄을 읽거나 구판 경고를 「처음」으로 물려받을 창 자체가 없다.
function remember(cacheFile, key, file, result, snap, inputs) {
  if (!snap || !inputs) return { status: 'changed' };
  const moved = () => !sameSnapshot(file, snap) || speechInputs(file) !== inputs;
  const { 파일: _abs, ...kept } = result;   // 이 PC 절대 경로는 공개 저장소에 올리지 않는다(Fable 검수 7)
  try {
    return withCacheLock(cacheFile, () => {
      const all = readCacheAll(cacheFile);
      if (moved()) return { status: 'changed' };
      const stat = snap;
      // 잰때: 흠 장부가 이 기록을 「그 판정 전에 기계가 띄운 것」으로 읽을 때 쓴다 — 판정 뒤에 다시 잰 기록을 앞선 경고로 세지 않게(11-15 3단계 GPT 검수 GA1)
      // 처음: 같은 영상(바이트 · 수정 시각 · sha256)을 도구 판이 바뀌어 다시 잴 때 그 영상을 처음 잰 때와 걸린 항목 이름을 넘겨 둔다 — 다시 재도 앞서 띄운 증거가
      //   사라지지 않게(잰때가 없는 옛 줄은 영상 수정 시각). 영상이 바뀌면 새로 시작한다. sha256이 있는 줄은 바이트까지 같아야 같은 영상이다 —
      //   크기 · 수정 시각만 같은 다른 렌더가 옛 「처음」을 물려받지 않게(GA1 · CA2). sha256이 없던 옛 줄은 크기 · 수정 시각으로 본다
      const 수정 = new Date(stat.mtimeMs).toISOString();
      const prev = all[key];
      const 같은영상 = prev && prev.바이트 === stat.size && prev.수정 === 수정 && (!prev.sha256 || prev.sha256 === snap.sha256);
      const 처음 = 같은영상 ? (prev.처음 || { 잰때: prev.잰때 || prev.수정, 걸림항목: [...new Set([].concat(prev.결과?.걸림 || []).map((h) => h && h.항목).filter(Boolean))] }) : undefined;
      all[key] = { 바이트: stat.size, 수정, sha256: snap.sha256, 도구: stamp(), 잰때: new Date().toISOString(), ...(처음 ? { 처음 } : {}), 결과: kept };
      writeCacheAtomic(cacheFile, JSON.stringify(all, null, 2) + '\n');
      if (moved()) {
        // 같은 잠금 안에서 직전 상태로 되돌린다 — 되돌려 쓰지 못해도 남은 줄은 구판 sha256이라 cached()가 읽지 않는다
        try {
          if (prev === undefined) delete all[key];
          else all[key] = prev;
          writeCacheAtomic(cacheFile, JSON.stringify(all, null, 2) + '\n');
        } catch { /* 위 까닭으로 넘어간다 */ }
        return { status: 'changed' };
      }
      return { status: 'saved' };
    });
  } catch (error) {
    // 잠금 · 읽기 · 쓰기가 실패한 사이에 영상이나 전사가 바뀌었으면 구판 결과를 쓰지 않고 다시 잰다 — 입력이 그대로일 때만 write-error다(GA4 · GA6)
    if (moved()) return { status: 'changed' };
    return { status: 'write-error', error };
  }
}

function reasonFor(prep, hit) {
  const table = prep.최종본판단 && typeof prep.최종본판단 === 'object' ? prep.최종본판단 : {};
  const exact = table[`${hit.항목}@${hit.초}`];
  const whole = table[hit.항목];
  const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  return text(exact) || text(whole);
}

// ── 까닭 없이 넘기지 않는다(11-23, 설계 검토 .tmp/검수/설계검토_넘김막기_20261123.md) ──
// 왜: 11-23 흠 장부 — 최근 20편에서 기계가 띄운 흠을 넘긴 21번 가운데 11번이 검사가 「확인할 것」으로 띄운 채 까닭 없이 최종 확인으로 갔다.
//   그 가운데 10번이 이 검사의 글자 가림(#5) · 같은 구도 · 되풀이(#50) · 끝(#2)이었다. 확인할 것은 한 번에 15~20개가 나와(시각 · 오마주 · 지난 편 닮음 같은
//   운영 항목) 점검표 번호가 붙은 품질 항목이 그 사이에 묻혔다.
// 무엇: 최종 확인을 아직 받지 않은 두 브랜드 편(차례 제작 중 · 다시 볼 차례 · 고칠 차례)에서, 아래 항목이 「확인할 것」이면 준비.json 「최종본판단」에 까닭이
//   없을 때 고칠 것으로 올린다. 고칠 것이 있는 편은 최종 확인 대기열에 들지 않는다(최종확인.js ready). 최종 확인을 받은 영상(열림)과 이미 걸린 편은 그대로다.
//   항목은 넘김이 실제로 난 것만 코드에 적는다 — 흠갈래.json에 규칙을 더해도 조용히 등록을 막는 항목이 되지 않게(설계 검토 GA13, 시험이 번호를 맞춘다).
//   yuhobuilds 굳음 · 화면멈춤 · 조용구간은 위 머리말의 까닭으로 확인할 것 그대로다. 끝 화면 길이(end-card)는 12-02부터 시작한 편만 받는다(아래 끝화면까닭).
// 까닭 열쇠: final-cut 항목은 위 reasonFor 그대로(「같은구도@초」 · 「되풀이」). 글자 자리는 「<code>@<군데 수>」 — 한 줄이 여러 자리를 합치므로, 까닭을 적은 뒤
//   다시 렌더해 군데가 늘면 다시 고칠 것이 된다(GA4). 최종 확인이 「미흡」이고 그 갈래에 같은 번호가 있으면 까닭이 있어도 고칠 것이다(그 영상을 다시 렌더할 때까지, 아래 까닭관문).
const 까닭항목 = { 같은구도: 50, 되풀이: 50, 끝소리: 2 };
const 까닭코드 = { 'text-right': 5, 'text-top': 5, 'text-bottom': 5, 'text-left': 5, 'cover-safe-area': 5 };
// 끝 화면 길이(올리기 전 검사 end-card, 점검표 2) — 12-01 유호님 「새 편부터 까닭 받기」. 편 폴더 날짜가 「부터」 이후인 편만 까닭이 없으면 고칠 것이다.
//   왜: 11-23에는 길이만 재는 규칙이라 뺐는데, 12-01 흠 장부의 까닭 없는 넘김 열 번 가운데 두 번(끝 화면 0.9초 · 1.5초)이 이 규칙이 띄운 채 넘어간 것이었다.
//   앞서 시작한 편(진행 중인 편)은 확인할 것 그대로 두고 알림 글만 붙인다 — 매일 판 게시가 이 고침으로 멈추지 않게.
//   까닭 열쇠는 「end-card@<초>」다 — 길이가 바뀌면 옛 까닭이 덮지 않는다. 고정 엔딩(2.2초)도 2.5~6초 밖이라 뜨므로 그 편은 까닭 한 줄을 적는다.
//   최종 확인 「미흡」 갈래에 2번(끝약함)이 있어도 까닭이 있으면 확인할 것이다 — 끝약함은 소리 · 그림의 힘까지 넓어, 고정 엔딩 길이를 못 바꾸는 편이 대기열에 못 드는 일을 막는다.
const 끝화면까닭 = { code: 'end-card', 번호: 2, 부터: '20261202' };
// 편 폴더 이름 끝의 날짜(YYYYMMDD) — 달력에 실제로 있는 2000년대 날짜만 받는다. 「_25000000」 같은 숫자 이름이나 없는 날(20270229 · 20261131)은
// 날짜가 아니다(GPT 검수 GA1: 새 편으로 읽혀 막혔다). 달력에 넣었다 꺼낸 값이 그대로일 때만 날짜다
function 편날짜(name) {
  const m = /_(20\d{2})(\d{2})(\d{2})$/.exec(String(name || ''));
  if (!m) return '';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? `${m[1]}${m[2]}${m[3]}` : '';
}
const 지난차례 = new Set(['관문 밖', '이미 나감', '이미 걸림', '열림', '등록 기다림', '판정 끝', '못 읽음']);

// 갈래 이름 · 번호 → 점검표 번호(흠갈래.json 「항목」). 못 읽으면 숫자 갈래만 센다
function 갈래번호들(갈래) {
  let 항목 = {};
  try { 항목 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'docs', '마케팅', '제작양식', '흠갈래.json'), 'utf8')).항목 || {}; } catch { /* 숫자만 */ }
  const out = new Set();
  for (const g of [].concat(갈래 || [])) {
    const m = /^[Kk#]?(\d{1,3})$/.exec(String(g).trim());
    if (m) out.add(Number(m[1]));
    else if (Number.isInteger(항목[g]?.번호)) out.add(항목[g].번호);
  }
  return out;
}

// 이 편에 까닭 관문이 켜지나 → { 켬, 미흡: Set(점검표 번호), 같은영상: (영상 파일) → 미흡을 받은 바로 그 영상인가, 끝화면: 끝 화면 길이도 까닭을 받는 편인가(폴더 날짜) }.
// 최종 확인 차례를 못 읽으면 켜지 않는다(검사 결과를 막는 쪽으로 틀리지 않게)
const 관문꺼짐 = () => ({ 켬: false, 미흡: new Set(), 같은영상: () => false });
function 까닭관문(bundle, 확인 = require('./최종확인.js')) {
  try {
    // LAB은 12-04 새 원본부터 최종 확인 관문에 들지만, 이 까닭 관문(확인할 것 → 고칠 것)은 두 브랜드 그대로 둔다 — LAB 새 편의 끝 힘은 ㉖ 이야기 관문이 본다
    if (bundle.prep?.브랜드 === 'LAB' || !확인.required(bundle.prep || {}, bundle.dir)) return 관문꺼짐();
    const s = 확인.stage(bundle);
    if (지난차례.has(s.차례)) return 관문꺼짐();
    // 지난 미흡 번호는 편이 아니라 영상마다 센다. 미흡을 받은 영상이 내용 그대로면(이름, 폴더, 게시글, 표지를 바꾸거나 다른 판만 다시 렌더해도) 계속 세고,
    // 다시 렌더한 영상에는 세지 않는다. 다시 렌더한 영상까지 세면 까닭을 적어도 고칠 것이 되어 최종 확인을 다시 받지 못한다(11-27 여행 동선 편).
    const r = 확인.read(bundle);
    const 받은 = new Set(r?.결과 === '미흡' ? [].concat(r.파일 || []).map((f) => f?.sha256).filter(Boolean) : []);
    const 같은영상 = (file) => { try { return 받은.has(확인.sha256(file)); } catch { return false; } };
    const 남음 = 받은.size > 0 && [...확인.videos(bundle).values()].some(같은영상);
    return { 켬: true, 미흡: 남음 ? 갈래번호들(r.갈래) : new Set(), 같은영상, 차례: s.차례, 끝화면: 편날짜(bundle.name) >= 끝화면까닭.부터 };
  } catch { return 관문꺼짐(); }
}

function 까닭붙이는법(열쇠, 번호) {
  return ` — 최종 확인 전에 고치거나, 일부러 둔 자리면 준비.json 「최종본판단」 {"${열쇠}": "까닭"}에 적는다(점검표 ${번호} · 기계가 띄운 흠은 까닭 없이 최종 확인으로 넘기지 않는다)`;
}

// 끝 화면 길이 한 줄 — 까닭이 있으면 까닭을 붙여 확인할 것, 없으면 새 편은 고칠 것 · 앞서 시작한 편은 알림만
function 끝화면까닭올림(f, table, 관문) {
  const 초 = (/끝 화면 ([\d.]+)초/.exec(String(f.message || '')) || [])[1];
  const 열쇠 = 초 ? `${끝화면까닭.code}@${초}` : 끝화면까닭.code;
  const why = typeof table[열쇠] === 'string' ? table[열쇠].trim() : '';
  if (why) return { ...f, message: `${f.message} · 「최종본판단」: ${why}` };
  if (관문.끝화면) return { ...f, level: FIX, message: `${f.message}${까닭붙이는법(열쇠, 끝화면까닭.번호)}` };
  const 날 = `${끝화면까닭.부터.slice(4, 6)}-${끝화면까닭.부터.slice(6)}`;
  return { ...f, message: `${f.message} — ${날}부터 시작한 편은 준비.json 「최종본판단」 {"${열쇠}": "까닭"}이 없으면 고칠 것이다(이 편은 폴더 날짜가 그 앞이거나 없어 알림만)` };
}

// 글자 자리 확인할 것(올리기 전 검사 ⑤)과 끝 화면 길이를 까닭이 없으면 고칠 것으로 — findings를 고쳐 돌려준다.
// 영상 여럿을 한 줄로 합친 글자 자리는 「미흡받은영상」(올리기 전 검사 mergeAcrossFiles)이 붙은 줄에만 지난 미흡을 센다. 표지는 영상이 아니라 편으로 센다
function 글자까닭올림(findings, prep, 관문, { 지문 } = {}) {
  if (!관문 || !관문.켬) return findings;
  prep = 예외.펼침(prep, 지문);
  const table = prep && prep.최종본판단 && typeof prep.최종본판단 === 'object' ? prep.최종본판단 : {};
  return findings.map((f) => {
    if (f && f.code === 끝화면까닭.code && f.level === LOOK) return 끝화면까닭올림(f, table, 관문);
    const 번호 = 까닭코드[f && f.code];
    if (!번호 || f.level !== LOOK) return f;
    const 군데 = (/(\d+)군데/.exec(String(f.message || '')) || [])[1] || '1';
    const 열쇠 = `${f.code}@${군데}`;
    const why = typeof table[열쇠] === 'string' ? table[열쇠].trim() : '';
    const 지난미흡 = 관문.미흡.has(번호) && (f.code === 'cover-safe-area' || f.미흡받은영상 === true);
    if (why && !지난미흡) return { ...f, message: `${f.message} · 「최종본판단」: ${why}` };
    const 미흡글 = why ? ` — 최종 확인이 이 흠(점검표 ${번호})으로 미흡이라 까닭이 있어도 고친다` : 까닭붙이는법(열쇠, 번호);
    return { ...f, level: FIX, message: `${f.message}${미흡글}` };
  });
}

// 잴 영상: 준비.json 「최종본」에 적힌 영상 + 판이 쓰는 영상 가운데 「최종본」에 없고 화질 낮춘 사본(올리기판)도 아닌 것.
// 올리기판은 최종본을 다시 누른 같은 그림이라 두 번 재지 않지만, 다른 렌더(끝 말 바꾼 틱톡판 등)는 따로 잰다(Fable 검수 6)
function targets(bundle, videoFiles) {
  const isVideo = (f) => 묶음.VIDEO ? 묶음.VIDEO.test(f) : /\.(mp4|mov|m4v|webm)$/i.test(f);
  const listed = [].concat(bundle.prep?.최종본 || []).filter((v) => typeof v === 'string' && v.trim()).map((v) => 묶음.resolve(bundle, v))
    .filter((f) => f && isVideo(f) && fs.existsSync(f));
  const seen = new Set(listed.map((f) => path.resolve(f).toLowerCase()));
  const extra = [...new Set(videoFiles)].filter((f) => !seen.has(path.resolve(f).toLowerCase()) && !(listed.length && 묶음.REDUCED.test(path.basename(f))));
  return [...listed, ...extra];
}

// 측정 중 영상이나 전사가 바뀌면 다시 재는 횟수 — 그래도 바뀌면 옛 결과로 통과시키지 않고 확인할 것 한 줄을 낸다(GB3)
const CHANGED_RETRIES = 1;

// bundle: 게시묶음 · videoFiles: 판이 쓰는 영상 파일 절대 경로 · run: 시험에서 바꿔 끼운다 · save: false면 기록을 쓰지 않는다(--저장안함)
// cacheDir: 이 PC 관측 캐시 폴더(기본 SYNK_최종본관문캐시 또는 저장소 .tmp/최종본검사캐시)
function finalCutFindings(bundle, videoFiles, { run = runTool, save = true, 관문 = null, cacheDir = null } = {}) {
  const findings = [];
  const prep = 예외.펼침(bundle.prep || {}, bundle.판지문);
  if (!applies(prep)) return findings;
  const cacheFile = path.join(bundle.dir, '게시', '최종본검사.json');
  const live = prep.브랜드 === 'synkbrief' || prep.사람편 === true;     // 실사 재연 — 모든 컷이 사람이 움직이는 영상
  for (const file of targets(bundle, videoFiles)) {
    const where = `최종본 ${path.basename(path.dirname(file))}/${path.basename(file)}`;
    const key = cacheKey(bundle, file);
    let inputs = speechInputs(file);
    let result = cached(cacheFile, key, file, inputs, save, cacheDir);
    if (!result) {
      // 측정 전 입력 지문을 적고, 끝난 뒤 달라졌으면 바뀌기 전 영상 · 전사로 잰 결과를 이번 판정에 쓰지 않는다(GB3)
      let changed = false;
      let failed = false;
      let writeError = null;
      for (let attempt = 0; attempt <= CHANGED_RETRIES; attempt++) {
        inputs = speechInputs(file);
        const beforeStat = snapshot(file);   // 측정 직전 스냅샷 — 기록에는 이것만 쓴다(GA4)
        const before = fingerprintOf(beforeStat, inputs);
        writeError = null;
        try {
          result = run(file);
        } catch (error) {
          findings.push({ level: LOOK, code: 'final-cut-failed', where, message: `최종본 검사를 못 했다(${maskPaths(error && error.message)}) — python -I -X utf8 tools/최종본검사.py <영상>으로 직접 돌려 보거나 컷 전수에서 눈으로 본다` });
          failed = true;
          break;
        }
        if (inputs) changed = !before || inputFingerprint(file) !== before;
        else {
          // 전사 후보 상태를 못 읽었다(speechInputs null, CA3) — 그것만으로 바뀐 것으로 보지 않는다. 영상 스냅샷이 그대로인지 보고,
          //   말 입력 지문을 낸 결과면 정밀 지문을 한 번 더 받아 대조한다. 판정은 그대로 쓰고 기록만 건너뛴다
          changed = !beforeStat || !sameSnapshot(file, beforeStat);
          if (!changed && typeof result.말입력지문 === 'string') {
            let current = null;
            try { current = run(file, true); } catch { /* 대조 못 함 — 바뀐 것으로 본다 */ }
            // 정밀 지문을 받는 동안 영상이 바뀌어도(말 측정을 꺼 지문이 같아도) 구판 결과를 쓰지 않는다(GA2)
            changed = !current || current.말입력지문 !== result.말입력지문 || !sameSnapshot(file, beforeStat);
          }
        }
        if (changed) continue;
        // 마지막 대조 뒤 · 저장 직전에 전사나 영상이 바뀌었으면 저장만 건너뛰지 않고 구판 결과를 버려 다시 잰다(GA7)
        if ((inputs && speechInputs(file) !== inputs) || !sameSnapshot(file, beforeStat)) { changed = true; continue; }
        const 다시잴말 = result.말입력지문 === null;
        if (save && inputs && !(result.못잼 || []).length && !다시잴말) {
          // 마지막 대조 뒤 · 기록 직전에 새 렌더로 바뀌었으면 remember가 쓰지 않고 changed를 돌려준다 — 구판 결과는 버리고 다시 잰다(GA4 · GA7)
          const saved = remember(cacheFile, key, file, result, beforeStat, inputs);
          if (saved.status === 'changed') { changed = true; continue; }
          if (saved.status === 'write-error') writeError = saved.error;
          else observe(file, result, inputs, cacheDir, beforeStat);
        }
        break;
      }
      if (failed) continue;
      if (changed) {
        // 실사 재연(굳음 · 같은판이 고칠 것인 편)에서는 고칠 것이다 — 렌더를 계속 바꿔 굳음 · 같은판 판정을 비켜 가지 못하게(Fable P1). 그 밖은 확인할 것
        findings.push({ level: live ? FIX : LOOK, code: 'final-cut-changed', where, message: `측정 중 영상이나 전사 입력이 바뀌어 다시 확인이 필요하다 — 렌더 · 받아쓰기가 끝난 뒤 올리기 전 검사를 다시 돌린다(바뀌기 전 결과는 쓰지 않았다${live ? ' · 실사 재연은 굳음 · 같은판을 확인하기 전까지 고칠 것' : ''})` });
        continue;
      }
      if (writeError) {
        findings.push({ level: LOOK, code: 'final-cut-unsaved', where, message: `최종본 검사 기록(게시/최종본검사.json)을 못 썼다(${maskPaths(writeError.code || writeError.message || '쓰기 실패')}) — 판정은 이번 측정 그대로다. 다음 검사가 다시 잰다` });
      }
    }
    for (const hit of result.걸림 || []) {
      const why = reasonFor(prep, hit);
      const hard = HARD.has(hit.항목) && !why && live;
      const tail = why ? ` · 「최종본판단」: ${why}` : ` — ${HOW[hit.항목] || '컷 전수에서 눈으로 본다'}${HARD.has(hit.항목) && live ? `. 사진 · 화면 속 인물처럼 일부러 둔 자리면 준비.json 「최종본판단」 {"${hit.항목}@${hit.초}": "까닭"}` : ''}`;
      // 까닭 관문(위 까닭항목): 최종 확인 전 편에서 까닭이 없거나, 이 영상이 그 번호로 「미흡」을 받은 그대로면 고칠 것
      const 번호 = 까닭항목[hit.항목];
      const 올림 = !hard && 관문 && 관문.켬 && 번호 && (!why || (관문.미흡.has(번호) && 관문.같은영상(file)));
      const 올림글 = 올림 ? (why ? ` — 최종 확인이 이 흠(점검표 ${번호})으로 미흡이라 까닭이 있어도 고친다` : 까닭붙이는법(`${hit.항목}@${hit.초}`, 번호)) : '';
      findings.push({ level: hard || 올림 ? FIX : LOOK, code: `final-cut-${hit.항목}`, where, message: `${hit.글}${tail}${올림글}` });
    }
    for (const miss of result.못잼 || []) {
      findings.push({ level: LOOK, code: 'final-cut-unmeasured', where, message: `${miss.항목}을 못 쟀다(${miss.오류}) — 이 항목은 컷 전수에서 1/8초 띠로 눈으로 본다${live && /굳음|같은판/.test(miss.항목) ? '(실사 재연의 고칠 것 항목이다)' : ''}` });
    }
  }
  return findings;
}

module.exports = { finalCutFindings, maskPaths, applies, inWindow, reasonFor, targets, FINAL_FROM, BRANDS, HARD, 까닭관문, 글자까닭올림, 까닭항목, 까닭코드, 끝화면까닭 };
