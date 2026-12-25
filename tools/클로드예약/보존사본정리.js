#!/usr/bin/env node
'use strict';
/**
 * 예약 보존 사본 정리 — 예약 회차가 끝난 뒤 따뜻한 사본 풀이 남긴 보존 사본(<풀 자리>-preserved/slot-N-<시각>-<uuid>, 자리는 따뜻한사본풀의 poolDirs) 가운데
 * 올리지 않은 커밋이 없는 것을, 결과물(과 다음 회차가 대조한 미커밋 변경)만 챙기고 치운다(2026-12-18 유호님 「공간확보 부탁해」 → 「고쳐 줘」).
 *
 * 왜: 회차가 git이 무시하는 결과물(렌더 · 그림 · 소리)을 남기면 실행기는 사본을 통째(12GB 안팎)로 보존 자리에 옮긴다. 이어올리기는 커밋이나
 *   미커밋 변경이 있는 사본만 다시 집으므로, 다 올라간 사본은 아무도 치우지 않고 쌓였다. 12-17~18 하루 사이 C: 여유가 81GB에서 25GB로 줄었고
 *   보존 사본 다섯이 54GB였다. 그 가운데 다 올라간 셋(39GB)의 결과물은 거의 전부(2.9GB 가운데 174MB 빼고) 공용 작업본에 같은 파일로 있었다.
 *
 * 미커밋만 남은 사본(12-18 둘째, 유호님 「응, 고쳐 줘」): 게시 예약은 끊기거나 시간이 모자라면 게시 기록 파일을 커밋하지 못한 채 사본을
 *   남긴다. 다음 회차가 그 파일을 대조(이어올리기 handoff)하고 제 일을 올리지만 사본은 아무도 치우지 않아 12GB씩 쌓였다. 그래서 커밋은 없고
 *   미커밋 변경만 있는 사본은 ① 같은 예약이 그 사본이 보존된 뒤 · 마지막으로 고쳐진 뒤에 정상으로 끝났거나(그 회차가 대조했다)
 *   ② 마지막 변경에서 72시간(이어올리기 MAX_AGE — 그 뒤로는 이어올리기도 손을 놓는다)이 지났으면, 바뀐 파일과 차이를 챙기고 치운다.
 *   올리지 않은 커밋이 있는 사본은 이어올리기 몫이라 여전히 건드리지 않는다.
 *
 * 하는 일:
 *   1. 고르기 — git이 아는 보존 사본 가운데 보존한 지 N시간(기본 30분, 미커밋 변경이나 고유 결과물이 있으면 6시간)이 지났고, 올리지 않은 커밋이 0개이며, 미커밋 변경이 없거나
 *      위 ①②를 채우고, 실행 중인 명령줄에 그 폴더가 보이지 않는 것.
 *   2. 챙기기 — 무시된 파일 가운데 버려도 되는 폴더(실행.js DISPOSABLE_DIRS와 같음) 밖의 것을 공용 작업본의 같은 경로와 크기 · SHA-256으로
 *      대조하고, 다르거나 없는 것만 정리 대기(<대기>/<날짜>_예약보존결과물/<사본 이름>/<경로>)로 복사해 다시 대조한다.
 *      미커밋 변경은 바뀐 파일 전부를 같은 자리의 미커밋/<경로>로, 추적 파일 차이를 미커밋.patch(git diff --binary HEAD)로,
 *      상태 줄을 미커밋상태.txt로 챙긴다. 정리 대기는 원본창고 정리대기보내기.py가 Drive에 올려 대조한 뒤 로컬에서 내린다.
 *   3. 치우기 — 지우기 직전에 커밋 · 미커밋 파일 · 무시 파일이 그대로인지 다시 보고, 안의 연결(junction · symlink)만 끊은 뒤
 *      `git worktree remove`로 지운다(--force는 챙긴 미커밋 변경이 있을 때만). 가지는 그 커밋이 origin/master에 그대로 들어 있을 때만 지운다.
 *   추적 파일은 원격에, 무시 결과물과 미커밋 변경은 공용 작업본이나 정리 대기에 남으므로 이 도구로 영구히 잃는 것은 없다.
 *   4. 마저 치우기(12-23 유호님 「고쳐 줘」) — 지우다 끊기면(붐비는 PC에서 git 한도 15분을 넘김 · PC가 꺼짐) git이 .git부터 지운 탓에 사본으로
 *      보이지 않아 말없이 남았다. 그래서 다 챙기고 다시 확인한 뒤 · 지우기 직전에 표시(장부 옆 지우는중/<사본 이름>.json)를 남기고, 다음 점검이 그 표시가
 *      있는 반쪽 폴더만 맨 먼저 마저 지운다. 표시 뒤에 새로 쓰인 파일이 있거나 가지 · 커밋이 표시와 다르면 남기고, 표시가 없는 반쪽은 지우지 않고 보고만 한다.
 *
 *   node tools/클로드예약/보존사본정리.js            미리 보기(고르고 대조만 한다 — 아무것도 바꾸지 않는다)
 *   node tools/클로드예약/보존사본정리.js --실행     챙기고 치운다
 *   선택지: --시간 N(모든 사본의 최소 대기 시간 지정) · --저장소 <경로>(기본 공용 작업본) · --대기 <정리 대기 뿌리>(기본 D:/SYNK_정리대기) · --제한분 N(기본 25)
 *           · --상태 <예약 상태 폴더>(기본 실행.js와 같은 %LOCALAPPDATA%/synk/claude-sched) · --json
 * 공간 지킴이(원본창고 공간지킴이.py)가 점검마다 운영 사본에서 `--실행 --json`으로 부른다. 끝 코드: 0 정상 · 1 멈춤 · 2 인자 오류.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const resume = require('./lib/이어올리기.js');
const 예약공통 = require('./lib/공통.js');
const { 공용작업본 } = require('../lib/공용작업본.js');

// 실행.js DISPOSABLE_DIRS와 같다 — 이 칸이 경로에 들면 지워도 잃지 않는 것으로 본다.
const 버려도되는폴더 = new Set(['.tmp', 'tmp', 'node_modules', '__pycache__', '.cache', 'dist', 'build', '.claude']);
const 보존이름 = /^slot-\d+-(\d+)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const 결과물상한 = { 개수: 50000, 바이트: 40 * 1024 ** 3 };
const GB = 1024 ** 3, MB = 1024 ** 2;
const 기가 = (b) => +(b / GB).toFixed(2);
const 메가 = (b) => +(b / MB).toFixed(1);

const 쓰는법 = [
  '쓰는 법 — node tools/클로드예약/보존사본정리.js [선택지]',
  '  (선택지 없음)        미리 보기 — 치울 사본과 챙길 결과물만 보인다',
  '  --실행               결과물을 정리 대기로 챙기고 다 올라간 보존 사본을 치운다',
  '  --시간 N             모든 사본에 최소 N시간을 적용한다. 생략하면 중복 사본은 30분, 미커밋 변경이나 고유 결과물이 있으면 6시간이다.',
  '  --저장소 <경로>      공용 작업본(기본: 이 도구가 든 작업본의 공용 작업본)',
  '  --대기 <경로>        결과물을 챙길 정리 대기 뿌리(기본 D:/SYNK_정리대기, 없으면 ~/SYNK_정리대기)',
  '  --제한분 N           이 시간이 지나면 새 사본을 시작하지 않는다(기본 25)',
  '  --상태 <경로>        예약 상태 폴더 — 미커밋만 남은 사본을 다음 회차가 대조했는지 본다(기본 실행.js와 같음)',
  '  --json               결과를 JSON으로 찍는다',
  '미커밋 변경만 남은 사본은 같은 예약이 그 뒤에 정상으로 끝났거나 72시간이 지났을 때만, 바뀐 파일과 차이를 챙기고 치운다.',
  '모르는 인자를 주면 아무것도 하지 않고 이 쓰는 법을 찍고 2로 끝난다.',
].join('\n');

function 인자읽기(argv) {
  const o = { 실행: false, json: false, 저장소: null, 대기: null, 상태: null, 제한분: 25 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => { const v = argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`); return v; };
    if (a === '--실행') o.실행 = true;
    else if (a === '--json') o.json = true;
    else if (a === '--시간' || a === '--제한분') {
      const n = Number(값());
      if (!Number.isFinite(n) || n < 0) throw new Error(`${a} 값이 숫자가 아니다`);
      o[a.slice(2)] = n;
    } else if (a === '--저장소') o.저장소 = path.resolve(값());
    else if (a === '--대기') o.대기 = path.resolve(값());
    else if (a === '--상태') o.상태 = path.resolve(값());
    else if (a === '--help' || a === '-h') o.도움 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

function 기본돌리기(cmd, args, timeout = 60_000, cwd) {
  const r = spawnSync(cmd, args, { cwd, timeout, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 });
  return { status: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || ''), error: r.error };
}

/** 실행 중인 모든 프로세스의 명령줄(소문자, 빗금은 /). 못 읽으면 null. tmp자동정리.js 명령줄들과 같은 방식. */
function 기본명령줄들() {
  if (process.platform !== 'win32') return '';
  const r = spawnSync('powershell', ['-NoProfile', '-Command',
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }) -join "`n"'],
  { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26, timeout: 120_000 });
  if (r.status !== 0 || typeof r.stdout !== 'string' || !r.stdout.trim()) return null;
  return r.stdout.toLowerCase().replace(/\\+/g, '/');
}

function 해시(파일) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(파일, 'r');
  try {
    const buf = Buffer.allocUnsafe(4 * MB);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

/** 폴더 안 파일 크기 합(연결은 따라가지 않는다)과 연결 목록. 기준ms를 주면 그 뒤에 생기거나 고쳐진 파일 · 연결도 모은다. 못읽음은 읽지 못한 자리 수. */
function 걷기(뿌리, 기준ms = Infinity) {
  let 바이트 = 0, 못읽음 = 0;
  const 연결 = [], 새것 = [];
  const stack = [뿌리];
  while (stack.length) {
    const d = stack.pop();
    let 항목;
    try { 항목 = fs.readdirSync(d, { withFileTypes: true }); } catch { 못읽음 += 1; continue; }
    for (const e of 항목) {
      const p = path.join(d, e.name);
      const 연결임 = e.isSymbolicLink();
      if (연결임) 연결.push(p);
      else if (e.isDirectory()) { stack.push(p); continue; }
      try {
        const st = fs.lstatSync(p);
        if (!연결임) 바이트 += st.size;
        if (st.mtimeMs > 기준ms || st.birthtimeMs > 기준ms) 새것.push(p);
      } catch (x) { if (x.code !== 'ENOENT') 못읽음 += 1; }
    }
  }
  return { 바이트, 연결, 새것, 못읽음 };
}

/**
 * 무시된 파일 가운데 버려도 되는 폴더 밖의 것 → Map(경로 → { 크기, 시각 }). 연결 너머의 파일은 사본 것이 아니므로 뺀다.
 * git을 읽지 못하거나 상한을 넘으면 null(fail-closed).
 */
function 무시결과물(사본, run) {
  const r = run('git', ['-C', 사본, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z'], 300_000);
  if (r.status !== 0) return null;
  let 실제뿌리;
  try { 실제뿌리 = fs.realpathSync.native(사본); } catch { return null; }
  const 안인가 = (p) => { const rel = path.relative(실제뿌리, p); return rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
  const 목록 = new Map();
  let 바이트 = 0;
  for (const rel of r.stdout.split('\0')) {
    if (!rel || rel.split('/').some((seg) => 버려도되는폴더.has(seg))) continue;
    const abs = path.join(사본, ...rel.split('/'));
    let st;
    try { st = fs.lstatSync(abs); } catch { continue; }
    if (!st.isFile()) continue;
    try { if (!안인가(fs.realpathSync.native(abs))) continue; } catch { continue; }
    목록.set(rel, { 크기: st.size, 시각: st.mtimeMs });
    바이트 += st.size;
    if (목록.size > 결과물상한.개수 || 바이트 > 결과물상한.바이트) return null;
  }
  return 목록;
}

const 같은목록 = (a, b) => Boolean(a && b) && a.size === b.size
  && [...a].every(([k, v]) => b.has(k) && b.get(k).크기 === v.크기 && b.get(k).시각 === v.시각);

/**
 * 미커밋 변경(추적 파일 수정 · 삭제와 새 파일) → Map(경로 → { 크기, 시각 }). 지운 파일은 { 크기: -1, 시각: 0 }.
 * git을 못 읽거나, 상한을 넘거나, 파일이 아닌 변경(연결 · 하위 모듈)이 있거나, 사본 밖을 가리키면 null(fail-closed — 사본을 남긴다).
 */
function 미커밋목록(사본, run) {
  const r = run('git', ['-C', 사본, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], 300_000);
  if (r.status !== 0) return null;
  let 실제뿌리;
  try { 실제뿌리 = fs.realpathSync.native(사본); } catch { return null; }
  const 목록 = new Map();
  let 바이트 = 0;
  for (const 칸 of r.stdout.split('\0')) {
    if (!칸) continue;
    const rel = 칸.slice(3);
    if (!rel || path.isAbsolute(rel) || rel.split('/').includes('..')) return null;
    const abs = path.join(사본, ...rel.split('/'));
    let st = null;
    try { st = fs.lstatSync(abs); } catch { /* 지운 파일 */ }
    if (!st) { 목록.set(rel, { 크기: -1, 시각: 0 }); continue; }
    if (!st.isFile()) return null;
    try {
      const rel실제 = path.relative(실제뿌리, fs.realpathSync.native(abs));
      if (!rel실제 || rel실제.startsWith('..') || path.isAbsolute(rel실제)) return null;
    } catch { return null; }
    목록.set(rel, { 크기: st.size, 시각: st.mtimeMs });
    바이트 += st.size;
    if (목록.size > 결과물상한.개수 || 바이트 > 결과물상한.바이트) return null;
  }
  return 목록;
}

/**
 * 미커밋만 남은 사본을 치워도 되나. ① 같은 예약이 보존 · 마지막 변경 뒤에 정상으로 끝났으면(그 회차가 이어올리기 handoff로 대조했다)
 * ② 마지막 변경 · 보존에서 이어올리기 MAX_AGE(72시간)가 지났으면(이어올리기도 손을 놓는다) 된다.
 */
function 미커밋판정(앞, 보존ms, 성공ms, 지금) {
  const 마지막 = Math.max(Number(앞.latest) || 0, Number(보존ms) || 0);
  if (Number.isFinite(성공ms) && 성공ms > 마지막) return { 됨: true, 까닭: '다음 회차가 대조함' };
  if (마지막 > 0 && 지금 - 마지막 >= resume.MAX_AGE) return { 됨: true, 까닭: `${resume.MAX_AGE / 3600_000}시간 지남` };
  return { 됨: false };
}

function 예약상태읽기(폴더) {
  try { return 예약공통.readState(폴더, { strict: true }); } catch { return null; }
}

/** 미커밋 변경을 챙긴다 — 바뀐 파일 전부(미커밋/<경로>, 다시 대조), 추적 파일 차이(미커밋.patch), 상태 줄(미커밋상태.txt). 어긋나면 던진다. */
function 미커밋챙기기(사본, 미커밋, 대기폴더, run) {
  fs.mkdirSync(대기폴더, { recursive: true });
  챙기기(사본, [...미커밋].filter(([, v]) => v.크기 >= 0).map(([rel, v]) => ({ rel, 크기: v.크기 })), path.join(대기폴더, '미커밋'));
  const 차이 = run('git', ['-c', 'core.quotepath=false', '-C', 사본, 'diff', '--binary', 'HEAD'], 300_000);
  if (차이.status !== 0) throw new Error(`git diff를 읽지 못했다: ${차이.stderr.trim().slice(0, 200)}`);
  fs.writeFileSync(path.join(대기폴더, '미커밋.patch'), 차이.stdout);
  const 상태 = run('git', ['-c', 'core.quotepath=false', '-C', 사본, 'status', '--short', '--untracked-files=all', '--no-renames'], 300_000);
  if (상태.status !== 0) throw new Error('git status를 읽지 못했다');
  fs.writeFileSync(path.join(대기폴더, '미커밋상태.txt'), 상태.stdout);
  for (const f of ['미커밋.patch', '미커밋상태.txt']) 디스크로(path.join(대기폴더, f));
}

/** 공용 작업본에 같은 경로 · 크기 · SHA-256으로 있는 것과 없는 것으로 나눈다. */
function 대조(사본, 목록, 메인) {
  const 같음 = [], 챙길 = [];
  for (const [rel, { 크기 }] of 목록) {
    const 원 = path.join(사본, ...rel.split('/'));
    const 짝 = path.join(메인, ...rel.split('/'));
    let 짝st = null;
    try { 짝st = fs.lstatSync(짝); } catch { /* 없음 */ }
    if (짝st && 짝st.isFile() && 짝st.size === 크기 && 해시(원) === 해시(짝)) 같음.push(rel);
    else 챙길.push({ rel, 크기 });
  }
  return { 같음, 챙길 };
}

function 날이름(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** 전원이 꺼져도 남게 디스크까지 내려보낸다. 읽기 전용이라 열지 못하는 파일은 지나친다(내용 대조는 따로 한다). */
function 디스크로(파일) {
  try { const fd = fs.openSync(파일, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } } catch { /* 위 */ }
}

/** 챙길 파일을 정리 대기로 복사하고 크기 · SHA-256을 다시 대조한다. 하나라도 어긋나면 던진다. */
function 챙기기(사본, 챙길, 대기폴더) {
  for (const { rel, 크기 } of 챙길) {
    const 원 = path.join(사본, ...rel.split('/'));
    const 갈 = path.join(대기폴더, ...rel.split('/'));
    fs.mkdirSync(path.dirname(갈), { recursive: true });
    fs.copyFileSync(원, 갈);
    if (fs.statSync(갈).size !== 크기 || 해시(갈) !== 해시(원)) throw new Error(`챙긴 파일이 원본과 다르다: ${rel}`);
    디스크로(갈);
  }
}

/** 사본 안의 연결만 끊는다(가리키는 원본은 그대로). 끊은 뒤 원본이 사라졌으면 던진다. */
function 연결끊기(연결들) {
  for (const p of 연결들) {
    let 대상 = null;
    try { 대상 = path.resolve(path.dirname(p), fs.readlinkSync(p)); } catch { /* 읽지 못함 */ }
    const 있었음 = 대상 ? fs.existsSync(대상) : false;
    try { fs.unlinkSync(p); } catch { fs.rmdirSync(p); }
    if (있었음 && !fs.existsSync(대상)) throw new Error(`연결을 끊다가 원본이 사라졌다: ${대상}`);
  }
}

const 있나 = (p) => { try { fs.lstatSync(p); return true; } catch (e) { return e.code !== 'ENOENT'; } };

/** 가지는 그 커밋이 origin/master에 그대로 들어 있을 때만, 가리키는 커밋이 그대로일 때 지운다. */
function 가지치우기(메인, run, 가지, head) {
  const 앞섬 = run('git', ['-C', 메인, 'rev-list', '--count', `origin/master..${head}`], 30_000);
  if (앞섬.status !== 0 || 앞섬.stdout.trim() !== '0') return false;
  return run('git', ['-C', 메인, 'update-ref', '-d', `refs/heads/${가지}`, head], 30_000).status === 0;
}

const 표시자리 = (메인) => path.join(메인, 'output', '크레딧작업', '보존사본정리', '지우는중');
const 표시파일 = (메인, 이름) => path.join(표시자리(메인), `${이름}.json`);

/** 지우기 직전 표시 — 이 사본은 다 챙기고(챙긴 것은 디스크까지 내려감) 다시 확인했다는 뜻이다. 쓰지 못하면 던진다(그러면 지우지 않는다). */
function 표시쓰기(메인, 이름, 값) {
  const 파일 = 표시파일(메인, 이름), 임시 = `${파일}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  // 때는 파일 시각과 견주므로 주입한 시계가 아니라 이 PC의 시계로 적는다.
  fs.writeFileSync(임시, JSON.stringify({ 사본: 이름, ...값, 때: Date.now() }) + '\n');
  디스크로(임시);
  fs.renameSync(임시, 파일);
}
const 표시지우기 = (메인, 이름) => fs.rmSync(표시파일(메인, 이름), { force: true });

/** 이름 → 표시. 읽지 못하거나 꼴이 다르면 null(그 사본은 지우지 않고 보고만 한다). */
function 표시읽기(메인) {
  const 답 = new Map();
  let 파일들 = [];
  try { 파일들 = fs.readdirSync(표시자리(메인)); } catch { /* 없음 */ }
  for (const f of 파일들) {
    const 이름 = f.endsWith('.json') ? f.slice(0, -5) : '';
    if (!보존이름.test(이름)) continue;
    let v = null;
    try { v = JSON.parse(fs.readFileSync(표시파일(메인, 이름), 'utf8')); } catch { /* 깨짐 */ }
    const 됨 = v && v.사본 === 이름 && /^wsched\/[a-z0-9-]+$/.test(v.가지) && /^[a-f0-9]{40,64}$/.test(v.head)
      && Number.isFinite(v.때) && v.때 <= Date.now() + 5000;
    답.set(이름, 됨 ? v : null);
  }
  return 답;
}

/** 지우다 끊긴 사본 — 보존 자리에 .git 없이 남은 폴더와, 표시만 남은 것(폴더나 git 장부를 다 못 치움). .git이 있으면 보통 사본으로 다룬다. */
function 끊긴사본들(보존자리들, 표시들) {
  const 자리 = new Map([...표시들.keys()].map((n) => [n, path.join(보존자리들[0], n)]));
  for (const 뿌리 of 보존자리들) {
    let 폴더들 = [];
    try { 폴더들 = fs.readdirSync(뿌리).filter((n) => 보존이름.test(n)); } catch { /* 없음 */ }
    for (const n of 폴더들) 자리.set(n, path.join(뿌리, n));
  }
  return [...자리].filter(([, dir]) => !있나(path.join(dir, '.git'))).map(([이름, dir]) => ({ 이름, dir, 표시: 표시들.get(이름) || null }));
}

/**
 * 끊긴 사본 하나를 마저 치운다. 답은 { 남김: 까닭, 오류? } · { 줄 }(치움 · 미리 보기) · {}(이미 다 치워져 표시만 거둠).
 * 표시는 앞선 회차가 결과물 · 미커밋 변경을 챙기고 다시 확인한 뒤에만 쓰므로, 표시와 어긋나는 것이 하나라도 있으면 남긴다.
 */
function 마저치우기({ 이름, dir, 표시 }, { 메인, 보존자리들, run, 실행 }) {
  const 폴더 = 있나(dir);
  if (!표시) {
    if (폴더) return { 남김: '지우다 끊긴 사본인데 챙겼다는 표시가 없음 — 손으로 확인한다' };
    if (실행) 표시지우기(메인, 이름);  // 깨진 표시만 남고 폴더는 없다
    return {};
  }
  const 목록 = run('git', ['-C', 메인, 'worktree', 'list', '--porcelain', '-z'], 60_000);
  if (목록.status !== 0) return { 남김: '끊긴 사본의 git 장부를 읽지 못함' };
  const 장부 = resume.parseWorktreeList(목록.stdout).find((w) => path.basename(w.path || '') === 이름);
  if (장부) {
    // 누가 다른 자리로 옮겨 되살렸거나 잠가 둔 사본이면 손대지 않는다. 폴더까지 지워졌으면 어느 보존 자리에 있었는지는 장부만 안다.
    const 제자리 = (폴더 ? [path.dirname(dir)] : 보존자리들).flatMap((뿌리) => {
      try { return [뿌리, fs.realpathSync.native(뿌리)]; } catch { return [뿌리]; /* 보존 자리가 없음 */ }
    });
    if (!제자리.some((뿌리) => path.resolve(뿌리, 이름).toLowerCase() === path.resolve(장부.path).toLowerCase())) return { 남김: '끊긴 사본이 git 장부에는 다른 자리로 적혀 있음' };
    if (장부.locked) return { 남김: '끊긴 사본이 git에서 잠겨 있음' };
    if (장부.branch !== `refs/heads/${표시.가지}` || 장부.head !== 표시.head) return { 남김: '끊긴 사본의 가지나 커밋이 표시와 다름' };
  }
  let 잰것 = { 바이트: 0, 연결: [] };
  if (폴더) {
    if (!resume.preservedPathOk({ pool: 'preserved', preservedRoot: path.dirname(dir), dir })) return { 남김: '끊긴 사본의 자리가 보존 자리가 아님' };
    잰것 = 걷기(dir, 표시.때);
    if (잰것.못읽음) return { 남김: `끊긴 사본에서 읽지 못한 자리 ${잰것.못읽음}곳` };
    if (잰것.새것.length) return { 남김: `지우다 끊긴 뒤에 새로 쓰인 파일 ${잰것.새것.length}개 — 손으로 확인한다` };
  }
  const 줄 = { 사본: 이름, 예약: 표시.예약, 가지: 표시.가지, GB: 기가(잰것.바이트), 결과물: 0, 같음: 0, 챙김: 0, 챙김MB: 0, 마저: true,
    ...(표시.챙긴곳 ? { 챙긴곳: 표시.챙긴곳 } : {}) };
  const 남은것 = 폴더 || Boolean(장부);
  if (!실행) return 남은것 ? { 줄: { ...줄, 미리보기: true } } : {};
  try {
    연결끊기(잰것.연결);
    if (폴더) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  } catch (e) { return { 남김: '끊긴 사본을 마저 지우지 못함 — 다음 점검이 다시 한다', 오류: e.message }; }
  if (있나(dir)) return { 남김: '끊긴 사본을 마저 지우지 못함 — 다음 점검이 다시 한다' };
  if (장부) {
    // git worktree prune은 다른 세션의 사본까지 뺄 수 있어 이 사본 하나만 뺀다.
    const rm = run('git', ['-C', 메인, 'worktree', 'remove', '--force', 장부.path], 120_000);
    if (rm.status !== 0) return { 남김: '폴더는 지웠으나 git 장부에서 빼지 못함 — 다음 점검이 다시 한다', 오류: rm.stderr.trim().slice(0, 300) };
  }
  줄.가지지움 = 가지치우기(메인, run, 표시.가지, 표시.head);
  표시지우기(메인, 이름);
  return 남은것 ? { 줄 } : {};
}

// 이어올리기 inspect는 git 한 번에 15초를 준다. C:가 붐빌 때(12-18 저녁 디스크 쉬는 틈 0%) 12GB 사본의 git status가 그보다 오래 걸려
// 「미커밋 변경을 확인하지 못함」으로 남았다 — 이 도구에서만 git 한 번에 5분까지 기다린다(실행기의 이어올리기 한도는 그대로).
const 느긋하게 = (run) => (cmd, args, timeout, cwd) => run(cmd, args, Math.max(Number(timeout) || 0, 300_000), cwd);

/**
 * 고르고(미리 보기) 또는 챙기고 치운다(--실행). 주입: run · 명령줄들 · now(시험용).
 * 답: { 실행, 저장소, 대기, 치움[], 남김[], 풀림GB, 멈춤? }
 */
function 정리(옵션 = {}, 주입 = {}) {
  const run = 주입.run || 기본돌리기;
  const now = 주입.now || Date.now;
  const 시작 = now();
  const 메인 = path.resolve(옵션.저장소 || 공용작업본(path.resolve(__dirname, '..', '..')));
  const 대기뿌리 = 옵션.대기 || (fs.existsSync('D:/') ? 'D:/SYNK_정리대기' : path.join(os.homedir(), 'SYNK_정리대기'));
  const 시간 = 옵션.시간 ?? 0.5, 미커밋시간 = 옵션.시간 ?? 6;
  const 제한ms = (옵션.제한분 ?? 25) * 60_000;
  const 답 = { 실행: Boolean(옵션.실행), 저장소: 메인, 대기: 대기뿌리, 시간, 미커밋시간, 치움: [], 남김: [], 풀림GB: 0 };
  const 남김 = (사본, 까닭, 덧 = {}) => 답.남김.push({ 사본: path.basename(사본), 까닭, ...덧 });
  const 늦음 = () => now() - 시작 > 제한ms;

  const 보존자리들 = resume.poolDirs(메인).map((p) => `${p}-preserved`);
  const 찾음 = resume.poolCopies({ mainRepo: 메인, run });
  if (!찾음.ok) return { ...답, 멈춤: 'git worktree list를 읽지 못했다' };
  const 보존들 = 찾음.found.filter((x) => x.pool === 'preserved');
  const 끊긴것 = 끊긴사본들(보존자리들, 표시읽기(메인));
  if (!보존들.length && !끊긴것.length) return 답;
  const 읽기 = 주입.명령줄들 || 기본명령줄들;
  const 명령줄 = 읽기();
  if (명령줄 === null) return { ...답, 멈춤: '실행 중인 프로세스 목록을 읽지 못했다' };
  const 도구 = resume.resumeTools({ mainRepo: 메인, run: 느긋하게(run), now });
  const 예약상태 = 예약상태읽기(옵션.상태 || 예약공통.defaultStateDir());
  const 성공시각 = (id) => Date.parse(예약상태?.tasks?.[id]?.lastSuccessAt);
  const 쓰는중 = (줄, dir) => 줄.includes(path.resolve(dir).toLowerCase().replace(/\\+/g, '/')) || 줄.includes(path.basename(dir).toLowerCase());

  for (const x of 끊긴것) {
    if (늦음()) { 남김(x.dir, '시간 제한 — 다음 회차로 넘김'); continue; }
    if (쓰는중(명령줄, x.dir)) { 남김(x.dir, '실행 중인 명령줄에 보임'); continue; }
    const r = 마저치우기(x, { 메인, 보존자리들, run, 실행: Boolean(옵션.실행) });
    if (r.남김) 남김(x.dir, r.남김, r.오류 ? { 오류: r.오류 } : {});
    else if (r.줄) {
      답.치움.push(r.줄);
      if (옵션.실행) 답.풀림GB = +(답.풀림GB + r.줄.GB).toFixed(2);
    }
  }

  for (const wt of 보존들) {
    const 이름 = path.basename(wt.dir);
    if (늦음()) { 남김(wt.dir, '시간 제한 — 다음 회차로 넘김'); continue; }
    const m = 보존이름.exec(이름);
    if (!m || !resume.preservedPathOk(wt)) { 남김(wt.dir, '보존 자리 이름이 아님'); continue; }
    const 나이 = now() - Number(m[1]);
    if (!(나이 >= 시간 * 3600_000)) { 남김(wt.dir, `보존한 지 ${시간}시간 안 됨`); continue; }
    const 사용중 = 줄 => 쓰는중(줄, wt.dir);
    if (사용중(명령줄)) {
      남김(wt.dir, '실행 중인 명령줄에 보임'); continue;
    }
    const 앞 = 도구.inspect(wt);
    if (!앞) { 남김(wt.dir, 'git 상태를 확인하지 못함'); continue; }
    if (앞.commits) { 남김(wt.dir, `올리지 않은 커밋 ${앞.commits}개`); continue; }
    if (앞.changes === null) { 남김(wt.dir, '미커밋 변경을 확인하지 못함'); continue; }
    let 미커밋 = null, 미커밋까닭 = null;
    if (앞.changes > 0) {
      if (나이 < 미커밋시간 * 3600_000) { 남김(wt.dir, `미커밋 변경 보존 ${미커밋시간}시간 안 됨`); continue; }
      const 판정 = 미커밋판정(앞, Number(m[1]), 성공시각(wt.id), now());
      if (!판정.됨) {
        남김(wt.dir, `미커밋 변경 ${앞.changes}개 — 같은 예약의 다음 회차가 대조하기 전(${resume.MAX_AGE / 3600_000}시간이 지나면 챙기고 치운다)`);
        continue;
      }
      미커밋 = 미커밋목록(wt.dir, run);
      if (!미커밋 || !미커밋.size) { 남김(wt.dir, '미커밋 파일을 다 읽지 못함(상한 넘음 · 파일 아닌 변경 포함)'); continue; }
      미커밋까닭 = 판정.까닭;
    }
    const 목록 = 무시결과물(wt.dir, run);
    if (!목록) { 남김(wt.dir, '무시된 결과물을 다 읽지 못함(또는 상한 넘음)'); continue; }
    const { 같음, 챙길 } = 대조(wt.dir, 목록, 메인);
    // 명령줄에 경로가 없는 자식이 결과물을 쓰는 경우에도 조기 정리는 기존 파일과 일치하는 사본에만 허용한다.
    if (나이 < 미커밋시간 * 3600_000 && (챙길.length || [...목록.values()].some(x => x.시각 > Number(m[1])))) {
      남김(wt.dir, '고유 결과물 또는 보존 뒤 수정된 파일이 있어 조기 정리 제외'); continue;
    }
    const 잰것 = 걷기(wt.dir);
    const 줄 = { 사본: 이름, 예약: wt.id, 가지: wt.branch, GB: 기가(잰것.바이트), 결과물: 목록.size, 같음: 같음.length,
      챙김: 챙길.length, 챙김MB: 메가(챙길.reduce((a, x) => a + x.크기, 0)),
      ...(미커밋 ? { 미커밋: 미커밋.size, 미커밋까닭 } : {}) };
    if (!옵션.실행) { 답.치움.push({ ...줄, 미리보기: true }); continue; }

    const 대기폴더 = path.join(대기뿌리, `${날이름(now())}_예약보존결과물`, 이름);
    try {
      챙기기(wt.dir, 챙길, 대기폴더);
      if (미커밋) 미커밋챙기기(wt.dir, 미커밋, 대기폴더, run);
    } catch (e) { 남김(wt.dir, '결과물을 정리 대기로 챙기지 못함', { 오류: e.message }); continue; }
    if (챙길.length || 미커밋) 줄.챙긴곳 = 대기폴더;

    // 지우기 직전 재확인 — 그새 커밋 · 변경 · 결과물이 생겼거나 바뀌었으면 남긴다(챙긴 사본은 정리 대기에 그대로 둔다).
    const 뒤 = 도구.inspect(wt);
    const 현재 = 읽기();
    if (현재 === null) { 남김(wt.dir, '정리 직전 프로세스 목록 확인 실패'); continue; }
    if (사용중(현재)) { 남김(wt.dir, '정리 직전 다른 프로세스가 사용 중'); continue; }
    if (!resume.preservedPathOk(wt)) { 남김(wt.dir, '정리 직전 보존 경로 변경'); continue; }
    const 뒤목록 = 무시결과물(wt.dir, run);
    const 뒤미커밋 = 미커밋 ? 미커밋목록(wt.dir, run) : null;
    if (!뒤 || 뒤.head !== 앞.head || 뒤.commits || 뒤.changes !== 앞.changes || !같은목록(목록, 뒤목록)
      || (미커밋 && !같은목록(미커밋, 뒤미커밋))) {
      남김(wt.dir, '지우기 직전 재확인에서 바뀐 것을 찾음'); continue;
    }
    try { 연결끊기(잰것.연결); } catch (e) { 남김(wt.dir, '안의 연결을 끊지 못함', { 오류: e.message }); continue; }
    // 여기서부터 끊기면 다음 점검이 이 표시를 보고 마저 치운다. 표시를 못 쓰면 지우지 않는다.
    try { 표시쓰기(메인, 이름, { 예약: wt.id, 가지: wt.branch, head: 앞.head, 챙긴곳: 줄.챙긴곳 }); }
    catch (e) { 남김(wt.dir, '지우는 중 표시를 쓰지 못함', { 오류: e.message }); continue; }
    // 미커밋 변경은 방금 챙기고 다시 대조했다 — 그때만 --force(없으면 git이 수정 파일 때문에 거절한다).
    const rm = run('git', ['-C', 메인, 'worktree', 'remove', ...(미커밋 ? ['--force'] : []), wt.dir], 900_000);
    if (rm.status !== 0) {
      const 오류 = (rm.stderr.trim() || rm.error?.message || '').slice(0, 300);
      if (있나(path.join(wt.dir, '.git'))) { 표시지우기(메인, 이름); 남김(wt.dir, 'git worktree remove가 거절함', { 오류 }); }
      else 남김(wt.dir, '지우다 끊김 — 다음 점검이 남은 것을 마저 치운다', { 오류 });
      continue;
    }
    줄.가지지움 = 가지치우기(메인, run, wt.branch, 앞.head);
    표시지우기(메인, 이름);
    답.치움.push(줄);
    답.풀림GB = +(답.풀림GB + 줄.GB).toFixed(2);
  }
  if (옵션.실행 && 답.치움.length) 장부쓰기(메인, 답, now());
  return 답;
}

function 장부쓰기(메인, 답, ms) {
  try {
    const 파일 = path.join(메인, 'output', '크레딧작업', '보존사본정리', '장부.jsonl');
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.appendFileSync(파일, JSON.stringify({ at: new Date(ms).toISOString(), 풀림GB: 답.풀림GB, 치움: 답.치움, 남김: 답.남김 }) + '\n');
  } catch { /* 장부를 못 써도 정리 결과는 그대로다 */ }
}

function 글로(답) {
  const 줄 = [];
  if (답.멈춤) 줄.push(`멈춤: ${답.멈춤}`);
  const 머리 = 답.실행 ? '치운 보존 사본' : '[미리 보기] 치울 수 있는 보존 사본';
  줄.push(`${머리} ${답.치움.length}개 · ${답.실행 ? 답.풀림GB : +답.치움.reduce((a, x) => a + x.GB, 0).toFixed(2)}GB`);
  for (const x of 답.치움) {
    if (x.마저) {
      줄.push(`  - ${x.예약} · ${x.GB}GB · 지난번에 지우다 끊긴 것을 마저 치움${x.챙긴곳 ? `(그때 챙긴 것은 ${x.챙긴곳})` : ''}`);
      continue;
    }
    줄.push(`  - ${x.예약} · ${x.GB}GB · 결과물 ${x.결과물}개 가운데 공용 작업본과 같음 ${x.같음} · 정리 대기로 챙김 ${x.챙김}개(${x.챙김MB}MB)`
      + (x.미커밋 ? ` · 미커밋 파일 ${x.미커밋}개 챙김(${x.미커밋까닭})` : '') + (x.챙긴곳 ? ` → ${x.챙긴곳}` : ''));
  }
  for (const x of 답.남김) 줄.push(`  남김: ${x.사본} — ${x.까닭}${x.오류 ? ` (${x.오류})` : ''}`);
  return 줄.join('\n');
}

function 실행(argv, 주입 = {}) {
  const log = 주입.log || console.log;
  let o;
  try { o = 인자읽기(argv); } catch (e) { log(`${e.message}\n${쓰는법}`); return 2; }
  if (o.도움) { log(쓰는법); return 0; }
  let 답;
  try {
    const { OS잠금 } = require('../lib/OS잠금.js');
    const 메인 = path.resolve(o.저장소 || 공용작업본(path.resolve(__dirname, '..', '..')));
    const 잠금 = 주입.잠금없이 ? null : OS잠금(path.join(메인, 'output', '크레딧작업', '보존사본정리', '잠금.sqlite'));
    if (잠금 && 잠금.busy) 답 = { 실행: o.실행, 치움: [], 남김: [], 풀림GB: 0, 멈춤: '다른 정리가 도는 중' };
    else {
      try { 답 = 정리(o, 주입); } finally { if (잠금) 잠금.풀기(); }
    }
  } catch (e) {
    답 = { 실행: o.실행, 치움: [], 남김: [], 풀림GB: 0, 멈춤: `오류: ${e.message}` };
  }
  log(o.json ? JSON.stringify(답) : 글로(답));
  return 답.멈춤 ? 1 : 0;
}

module.exports = { 정리, 실행, 인자읽기, 무시결과물, 미커밋목록, 미커밋판정, 미커밋챙기기, 대조, 걷기, 챙기기, 연결끊기, 같은목록, 표시파일, 글로, 쓰는법, 버려도되는폴더 };

if (require.main === module) process.exitCode = 실행(process.argv.slice(2));
