#!/usr/bin/env node
/**
 * 일꾼 렌더 — 무거운 Remotion 영상 렌더링·FFmpeg·Playwright 작업을 구글 클라우드 일꾼 서버(synk-worker-1)에서 고속 실행한다.
 *
 * 왜: 유호님 노트북에서 Remotion(헤드리스 크롬 12~18개)과 FFmpeg가 돌면 CPU 100%·디스크 지연이 겹쳐 대화 세션과 다른 예약이 밀린다.
 *     일꾼 서버(c2d-standard-16 스팟 · 16 vCPU · 64GB · Chromium 156 · FFmpeg 7.1 · Remotion 4.0.535 캐시)로 넘겨
 *     노트북 부하 없이 수 배 빠르게 렌더하고, 결과 MP4의 SHA-256을 대조한 뒤 원자적으로 로컬에 회수한다.
 *
 * 사용법:
 *   node tools/일꾼렌더.js --점검 [--json]
 *   node tools/일꾼렌더.js <편 폴더 또는 remotion 폴더> --목록
 *   node tools/일꾼렌더.js <편 폴더 또는 remotion 폴더> --컴포지션 <ID> --출력 <로컬 MP4 경로> [--동시 <1~16>] [--props <JSON 또는 파일>] [--오디오비트레이트 <384k>] [--로컬대체] [--유지]
 *     --로컬대체(또는 SYNK_원격렌더_로컬대체=1): 서버를 못 쓰거나 원격 렌더가 실패하면 이 PC의 Remotion으로 이어서 렌더한다.
 *   node tools/일꾼렌더.js <편 폴더 또는 remotion 폴더> --명령 "<원격 작업폴더 내 명령>" [--회수 <상대경로>] [--출력 <로컬 경로>] [--유지]
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const 일꾼서버 = require('./일꾼서버.js');

const 기본동시 = 16;
const 최대동시 = 일꾼서버.코어수; // Remotion은 서버 코어 수보다 큰 값을 거절한다
const 원격작업뿌리 = '~/render-jobs';
const 원격캐시경로 = '~/remotion-cache';
const 원격크롬경로 = '/usr/bin/chromium';
const 기본시간한도ms = 30 * 60 * 1000;
const 작업ID꼴 = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const 컴포지션꼴 = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._:-]{0,127}$/;

// Remotion에 그대로 넘기는 값이라 숫자와 단위만 받는다(384k · 192k · 1M).
const 오디오비트레이트꼴 = /^(?:[0-9]{2,4}[kKmM]|[1-9][mM])$/;

const 전송제외이름 = new Set([
  'node_modules', '.git', '.tmp', 'out', 'dist', '.cache', '.remotion', '.parcel-cache',
]);

/** POSIX 셸 싱글쿼트 안전 이스케이프 */
function 셸따옴(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

/** 상대 경로 안전 검사 (절대 경로, 드라이브, .. 순회 차단) */
function 안전상대경로(rel) {
  const s = String(rel || '').replace(/\\/g, '/').trim();
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s)) {
    throw new Error(`허용되지 않는 상대 경로다: ${rel}`);
  }
  const parts = s.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..' || p.includes('\0'))) {
    throw new Error(`경로 순회 또는 잘못된 세그먼트가 포함됐다: ${rel}`);
  }
  return s;
}

const 린트전용패키지꼴 = /^(?:@types\/|@remotion\/eslint-|eslint(?:$|[-/])|prettier$|typescript$)/;

/**
 * Remotion 캐시(~/remotion-cache/package.json)와 프로젝트 package.json의 호환 여부를 판정한다.
 * 프로젝트의 모든 dependencies와 빌드/런타임용 devDependencies가 캐시에 존재하고 동일한 버전이면 true.
 */
function 패키지호환여부(프로젝트pkg, 캐시pkg) {
  if (!프로젝트pkg || !캐시pkg) return false;
  const pDeps = 프로젝트pkg.dependencies || {};
  const pDevDeps = 프로젝트pkg.devDependencies || {};
  const cAll = { ...(캐시pkg.devDependencies || {}), ...(캐시pkg.dependencies || {}) };
  const keys = Object.keys(pDeps);
  if (!keys.length) return false;
  const 정규화 = (v) => String(v || '').trim().replace(/^[~^]/, '');
  for (const k of keys) {
    if (!Object.prototype.hasOwnProperty.call(cAll, k)) return false;
    if (정규화(pDeps[k]) !== 정규화(cAll[k])) return false;
  }
  for (const k of Object.keys(pDevDeps)) {
    if (린트전용패키지꼴.test(k)) continue;
    if (!Object.prototype.hasOwnProperty.call(cAll, k)) return false;
    if (정규화(pDevDeps[k]) !== 정규화(cAll[k])) return false;
  }
  return true;
}

/** 전송 대상 선별: remotion 프로젝트 폴더에서 무거운 불필요 파일/출력물 제외 목록 반환 */
function 전송제외목록(작업폴더, { 모드 = 'render', 회수상대경로 = null } = {}) {
  const 제외 = [
    '--exclude=node_modules',
    '--exclude=.git',
    '--exclude=.tmp',
    '--exclude=out',
    '--exclude=.remotion',
    '--exclude=.cache',
    '--exclude=*.log',
  ];
  // render/list 모드에서는 최상위 이전 출력 영상을 제외한다.
  // cmd 모드에서는 입력 영상을 보존하되, --회수 출력 대상 파일 자체만 제외해 -y 없는 반복 ffmpeg 덮어쓰기 충돌을 막는다.
  if (모드 !== 'cmd' && 작업폴더 && fs.existsSync(작업폴더)) {
    for (const ent of fs.readdirSync(작업폴더, { withFileTypes: true })) {
      if (ent.isFile() && /\.(mp4|mov|mkv)$/i.test(ent.name)) {
        제외.push(`--exclude=./${ent.name}`);
      }
    }
  } else if (모드 === 'cmd' && 회수상대경로) {
    제외.push(`--exclude=./${안전상대경로(회수상대경로)}`);
  }
  return 제외;
}

/** 입력 폴더에서 실제 remotion 프로젝트 루트를 찾는다(<폴더>/remotion 또는 <폴더> 자체) */
function 프로젝트폴더찾기(입력경로) {
  const abs = path.resolve(입력경로);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    throw new Error(`폴더를 찾지 못했다: ${abs}`);
  }
  const 하위 = path.join(abs, 'remotion');
  if (fs.existsSync(path.join(하위, 'package.json'))) return 하위;
  if (fs.existsSync(path.join(abs, 'package.json'))) return abs;
  return abs;
}

function 오디오비트레이트검사(v) {
  if (typeof v !== 'string' || !오디오비트레이트꼴.test(v)) throw new Error(`--오디오비트레이트 형식이 올바르지 않다: ${v} (예: 384k, 192k, 1M)`);
  return v;
}

/** 원격 렌더를 쓸 수 없는 까닭 — 없으면 null. 네트워크는 부르지 않는다. */
function 원격비활성까닭() {
  if (process.env.SYNK_일꾼 === '끔') return 'SYNK_일꾼=끔';
  if (process.env.SYNK_원격렌더 === '끔') return 'SYNK_원격렌더=끔';
  const 열쇠 = path.join(os.homedir(), '.ssh', 'synk_worker');
  if (!fs.existsSync(열쇠)) return '이 PC에 일꾼 열쇠(~/.ssh/synk_worker)가 없다';
  return null;
}

/** 이 PC에서 같은 렌더를 돌릴 명령 — 셸 없이 remotion-cli.js를 바로 부른다. */
function 로컬대체명령짓기({ 프로젝트폴더, 컴포지션, 출력, 오디오비트레이트 = null, props = null }) {
  if (!컴포지션꼴.test(String(컴포지션 || ''))) throw new Error(`컴포지션 ID 형식이 올바르지 않다: ${컴포지션}`);
  if (!출력) throw new Error('로컬 대체 렌더에는 출력 경로가 필요하다');
  const cwd = path.resolve(프로젝트폴더);
  const cli = path.join(cwd, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
  if (!fs.existsSync(cli)) throw new Error(`로컬 Remotion을 찾지 못했다: ${cli}`);
  const args = [cli, 'render', 컴포지션, path.resolve(출력)];
  if (오디오비트레이트) args.push(`--audio-bitrate=${오디오비트레이트검사(오디오비트레이트)}`);
  // cwd가 프로젝트 폴더로 바뀌므로 파일로 준 props는 절대 경로로 넘긴다.
  if (props) args.push(`--props=${fs.existsSync(props) ? path.resolve(props) : props}`);
  return { cmd: process.execPath, args, cwd };
}

function 인자파싱(argv) {
  const 옵션 = {
    점검: false,
    json: false,
    목록: false,
    유지: false,
    폴더: null,
    컴포지션: null,
    출력: null,
    동시: 기본동시,
    props: null,
    오디오비트레이트: null,
    로컬대체: process.env.SYNK_원격렌더_로컬대체 === '1',
    명령: null,
    회수: null,
    타임아웃ms: 기본시간한도ms,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`);
      return argv[++i];
    };
    if (a === '--점검') 옵션.점검 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--목록') 옵션.목록 = true;
    else if (a === '--유지') 옵션.유지 = true;
    else if (a === '--로컬대체') 옵션.로컬대체 = true;
    else if (a === '--오디오비트레이트') 옵션.오디오비트레이트 = 오디오비트레이트검사(값());
    else if (a === '--컴포지션') 옵션.컴포지션 = 값();
    else if (a === '--출력') 옵션.출력 = 값();
    else if (a === '--props') 옵션.props = 값();
    else if (a === '--명령') 옵션.명령 = 값();
    else if (a === '--회수') 옵션.회수 = 값();
    else if (a === '--동시') {
      const n = Number(값());
      if (!Number.isInteger(n) || n < 1 || n > 최대동시) throw new Error(`--동시 값은 1~${최대동시} 정수여야 한다`);
      옵션.동시 = n;
    } else if (a === '--타임아웃초') {
      const sec = Number(값());
      if (!Number.isFinite(sec) || sec < 30 || sec > 7200) throw new Error('--타임아웃초는 30~7200 사이여야 한다');
      옵션.타임아웃ms = Math.round(sec * 1000);
    } else if (!a.startsWith('--') && !옵션.폴더) {
      옵션.폴더 = a;
    } else {
      throw new Error(`알 수 없는 인자: ${a}`);
    }
  }
  if (!옵션.점검 && !옵션.폴더) throw new Error('편 폴더(또는 remotion 폴더)나 --점검을 지정해 주세요');
  if (옵션.컴포지션 && !컴포지션꼴.test(옵션.컴포지션)) {
    throw new Error(`컴포지션 ID 형식이 올바르지 않다: ${옵션.컴포지션}`);
  }
  if (!옵션.점검 && !옵션.목록 && !옵션.명령 && (!옵션.컴포지션 || !옵션.출력)) {
    throw new Error('렌더 실행에는 --컴포지션 <ID>와 --출력 <로컬 MP4 경로>가 모두 필요하다');
  }
  if (옵션.회수) {
    옵션.회수 = 안전상대경로(옵션.회수);
    if (!옵션.출력) throw new Error('--회수에는 --출력 <로컬 경로>가 필요하다');
  }
  return 옵션;
}

/** 프로세스 시작 시각(리눅스 /proc/<pid>/stat 22번째 칸)을 찍는 셸 조각. 프로세스 이름에 공백이 있어도 맞게 이름 뒤부터 센다. */
const 시작시각셸 = (pid) => `sed 's/^.*) //' "/proc/${pid}/stat" 2>/dev/null | awk '{print $20}'`;

// 「PID 시작시각」 한 줄 — PID만으로는 나중에 같은 번호를 받은 남의 프로세스와 구별되지 않는다.
const 활성표식줄 = `printf '%s %s\\n' "$$" "$(${시작시각셸('$$')})" > "$JOB_DIR/.active.pid"`;

/** 돌고 있는(.active.pid가 산) 남의 작업은 두고, 6시간 넘게 버려진 폴더만 치우는 줄. */
function 버린작업치우기줄(작업ID) {
  return `for d in ${원격작업뿌리}/*; do [ -d "$d" ] || continue; [ "$(basename "$d")" = ${셸따옴(작업ID)} ] && continue; if [ -f "$d/.active.pid" ] && kill -0 "$(awk '{print $1; exit}' "$d/.active.pid" 2>/dev/null)" 2>/dev/null; then continue; fi; if [ -n "$(find "$d" -maxdepth 0 -mmin +360 2>/dev/null)" ]; then rm -rf "$d" 2>/dev/null || true; fi; done`;
}

/** 원격 렌더 bash 스크립트를 안전하게 조립한다(모든 동적 값은 싱글쿼트 이스케이프) */
function 원격렌더스크립트짓기({ 작업ID, 모드, 컴포지션, 동시, 캐시사용, props파일, 오디오비트레이트, 커스텀명령, 회수상대경로 }) {
  if (!작업ID꼴.test(작업ID)) throw new Error(`작업 ID 형식 오류: ${작업ID}`);
  const 작업자리 = `${원격작업뿌리}/${작업ID}`;
  const 출력파일 = 'out/worker-render.mp4';
  const 줄 = [
    'set -euo pipefail',
    `JOB_DIR=${작업자리}`,
    'touch "$JOB_DIR"',
    'cd "$JOB_DIR"',
    // 현재 작업 PID를 .active.pid에 남겨 6시간 이상 걸리는 다른 활성 작업 폴더가 자동 정리로 삭제되지 않게 보호한다.
    활성표식줄,
    'trap \'rm -f "$JOB_DIR/.active.pid"\' EXIT',
    // 신호를 받으면 끝낸다 — PID 표식만 지우고 계속 돌면 정리 명령이 이 작업을 찾지 못한다.
    'trap \'exit 143\' INT TERM',
    버린작업치우기줄(작업ID),
  ];
  if (모드 === 'render' || 모드 === 'list') {
    if (캐시사용) {
      줄.push(`if [ -L node_modules ]; then rm -f node_modules; fi`);
      줄.push(`if [ -d ${원격캐시경로}/node_modules ] && [ ! -e node_modules ]; then ln -s ${원격캐시경로}/node_modules node_modules; fi`);
    } else {
      줄.push('if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi');
    }
    줄.push('export SYNK_RENDER_CPU=1');
    줄.push('mkdir -p out');
  }
  if (모드 === 'list') {
    줄.push(`./node_modules/.bin/remotion compositions --browser-executable=${셸따옴(원격크롬경로)} </dev/null`);
  } else if (모드 === 'render') {
    const 소리Arg = 오디오비트레이트 ? ` --audio-bitrate=${셸따옴(오디오비트레이트검사(오디오비트레이트))}` : '';
    const propsArg = props파일 ? ` --props=${셸따옴(props파일)}` : '';
    줄.push(
      `./node_modules/.bin/remotion render ${셸따옴(컴포지션)} ${셸따옴(출력파일)}` +
      ` --browser-executable=${셸따옴(원격크롬경로)} --concurrency=${Number(동시)}${소리Arg}${propsArg} </dev/null`
    );
    줄.push(`SHA=$(sha256sum ${셸따옴(출력파일)} | awk '{print $1}')`);
    줄.push(`BYTES=$(stat -c '%s' ${셸따옴(출력파일)})`);
    줄.push('echo "@@RENDER_OK $SHA $BYTES"');
  } else if (모드 === 'cmd') {
    // bash -s의 stdin을 커스텀 명령(예: ffmpeg)이 삼키지 않게 차단하고, 줄 끝 주석(# ...)이 닫는 괄호를 삼키지 않도록 줄바꿈으로 감싼다.
    줄.push(`(\n${커스텀명령}\n) </dev/null`);
    if (회수상대경로) {
      const safeRel = 안전상대경로(회수상대경로);
      줄.push(`test -f ${셸따옴(safeRel)}`);
      줄.push(`SHA=$(sha256sum ${셸따옴(safeRel)} | awk '{print $1}')`);
      줄.push(`BYTES=$(stat -c '%s' ${셸따옴(safeRel)})`);
      줄.push('echo "@@RENDER_OK $SHA $BYTES"');
    }
  }
  return 줄.join('\n') + '\n';
}

/**
 * 연결이 끊겨도 서버에 남은 작업(.active.pid의 세션)까지 멈추고 작업 폴더를 지우는 명령. 자기 ssh 세션은 죽이지 않는다.
 * 적어 둔 시작 시각이 지금 그 PID의 시작 시각과 같을 때만 멈춘다 — 다르거나 못 읽으면 남의 프로세스로 보고 폴더만 지운다.
 */
function 원격정리명령(작업ID) {
  if (!작업ID꼴.test(String(작업ID || ''))) throw new Error(`작업 ID 형식 오류: ${작업ID}`);
  return [
    `d=${원격작업뿌리}/${작업ID}`,
    'p=$(awk \'{print $1; exit}\' "$d/.active.pid" 2>/dev/null)',
    't=$(awk \'{print $2; exit}\' "$d/.active.pid" 2>/dev/null)',
    'case "$p" in ""|*[!0-9]*) p="";; esac',
    'case "$t" in ""|*[!0-9]*) t="";; esac',
    `if [ -n "$p" ] && [ -n "$t" ] && [ "$(${시작시각셸('$p')})" = "$t" ]; then s=$(ps -o sid= -p "$p" 2>/dev/null | tr -d ' '); me=$(ps -o sid= -p $$ | tr -d ' '); if [ -n "$s" ] && [ "$s" -gt 1 ] && [ "$s" != "$me" ]; then pkill -KILL -s "$s"; fi; fi`,
    'rm -rf "$d"',
  ].join('; ');
}

function 원격실행(주소, 명령, { input, timeout = 120000, maxBuffer = 64 << 20 } = {}) {
  return spawnSync('ssh', [...일꾼서버.ssh인자(주소), 명령], {
    input,
    encoding: 'utf8',
    timeout,
    maxBuffer,
    windowsHide: true,
  });
}

async function 서버점검(json출력 = false) {
  const 주소 = await 일꾼서버.주소얻기({ 켜기: true });
  if (!주소) throw new Error('일꾼 서버를 켜지 못했다');
  const script = `node -e '
const os = require("os"), fs = require("fs"), { execSync } = require("child_process");
const run = (c) => { try { return execSync(c, { encoding: "utf8", timeout: 8000 }).trim(); } catch { return null; } };
const cachePkg = fs.existsSync(os.homedir() + "/remotion-cache/package.json")
  ? JSON.parse(fs.readFileSync(os.homedir() + "/remotion-cache/package.json", "utf8")) : null;
console.log(JSON.stringify({
  cpus: os.cpus().length,
  memTotalGB: Math.round(os.totalmem() / 1073741824),
  memFreeGB: Math.round(os.freemem() / 1073741824),
  disk: run("df -h / | tail -1"),
  node: process.version,
  chromium: run("chromium --version"),
  ffmpeg: run("ffmpeg -version | head -n 1"),
  docker: run("docker --version"),
  remotionCacheVersion: cachePkg?.dependencies?.remotion || null,
  idleTimer: run("systemctl is-active synk-idle-stop.timer"),
  suitFont: fs.existsSync("/usr/local/share/fonts/synk/SUIT-Variable.woff2"),
}));
'`;
  const r = 원격실행(주소, script, { timeout: 60000 });
  if (r.status !== 0) throw new Error(`점검 실패: ${(r.stderr || r.stdout || '').slice(0, 400)}`);
  const info = JSON.parse(r.stdout.trim().split('\n').pop());
  if (json출력) console.log(JSON.stringify(info, null, 2));
  else {
    console.log(`\n일꾼 렌더 환경 — ${일꾼서버.서버이름} (${주소})`);
    console.log(`  CPU/RAM: ${info.cpus}코어 · ${info.memFreeGB}/${info.memTotalGB}GB 가용`);
    console.log(`  디스크: ${info.disk}`);
    console.log(`  도구: Node ${info.node} · ${info.chromium} · ${info.docker}`);
    console.log(`  FFmpeg: ${info.ffmpeg}`);
    console.log(`  Remotion 캐시: ${info.remotionCacheVersion || '없음'} · SUIT 폰트: ${info.suitFont ? '있음' : '없음'} · 자동종료: ${info.idleTimer}\n`);
  }
  return info;
}

/** 프로젝트 폴더를 tar→ssh 파이프 스트리밍으로 전송(1GiB 초과 프로젝트도 메모리 제한 없이 처리) */
function 프로젝트전송(주소, 로컬폴더, 작업ID, { 모드 = 'render', 회수상대경로 = null } = {}) {
  const 제외 = 전송제외목록(로컬폴더, { 모드, 회수상대경로 });
  const mkdirAndUntar = `mkdir -p ${원격작업뿌리}/${작업ID} && tar -xf - -m -C ${원격작업뿌리}/${작업ID} && touch ${원격작업뿌리}/${작업ID}`;
  return new Promise((resolve, reject) => {
    let bytes = 0;
    let tarErr = '';
    let sshErr = '';
    let settled = false;
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      try { tarProc.kill(); } catch { /* ignore */ }
      try { sshProc.kill(); } catch { /* ignore */ }
      reject(err);
    };
    const tarProc = spawn('tar', ['-cf', '-', ...제외, '-C', 로컬폴더, '.'], { windowsHide: true });
    const sshProc = spawn('ssh', [...일꾼서버.ssh인자(주소), mkdirAndUntar], { windowsHide: true });
    const timer = setTimeout(() => finishErr(new Error('원격 프로젝트 전송 시간 초과(10분)')), 600000);
    tarProc.on('error', (e) => { clearTimeout(timer); finishErr(new Error(`tar 실행 실패: ${e.message}`)); });
    sshProc.on('error', (e) => { clearTimeout(timer); finishErr(new Error(`ssh 실행 실패: ${e.message}`)); });
    tarProc.stderr.on('data', (d) => { if (tarErr.length < 4000) tarErr += d.toString('utf8'); });
    sshProc.stderr.on('data', (d) => { if (sshErr.length < 4000) sshErr += d.toString('utf8'); });
    sshProc.stdin.on('error', () => { /* ssh 조기 종료 시 close에서 처리 */ });
    tarProc.stdout.on('data', (chunk) => { bytes += chunk.length; });
    tarProc.stdout.pipe(sshProc.stdin);

    let tarCode = null;
    let sshCode = null;
    const maybeDone = () => {
      if (settled) return;
      // ssh가 먼저 실패 종료하면 파이프에 막힌 tar를 즉시 중단해 10분 타임아웃 대기를 막는다.
      if (sshCode !== null && sshCode !== 0) {
        clearTimeout(timer);
        return finishErr(new Error(`원격 전송 실패(${sshCode}): ${sshErr.slice(0, 400)}`));
      }
      if (tarCode !== null && tarCode !== 0) {
        clearTimeout(timer);
        return finishErr(new Error(`로컬 tar 묶기 실패(${tarCode}): ${tarErr.slice(0, 400)}`));
      }
      if (tarCode === null || sshCode === null) return;
      clearTimeout(timer);
      settled = true;
      resolve(bytes);
    };
    tarProc.on('close', (code) => { tarCode = code ?? 1; maybeDone(); });
    sshProc.on('close', (code) => { sshCode = code ?? 1; maybeDone(); });
  });
}

/** 원격 결과 파일을 SSH 스트림으로 내려받아 SHA-256 검증 후 원자 교체(1GiB 초과 MP4도 스트리밍 처리) */
function 결과회수(주소, 원격경로, 로컬출력경로, 기대해시, 기대바이트) {
  const absOut = path.resolve(로컬출력경로);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const tmpOut = `${absOut}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    let totalBytes = 0;
    let sshErr = '';
    let settled = false;
    const outStream = fs.createWriteStream(tmpOut);
    const sshProc = spawn('ssh', [...일꾼서버.ssh인자(주소), `cat ${셸따옴(원격경로)}`], { windowsHide: true });
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { sshProc.kill(); } catch { /* ignore */ }
      try { outStream.destroy(); } catch { /* ignore */ }
      try { fs.rmSync(tmpOut, { force: true }); } catch { /* ignore */ }
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error('결과 내려받기 시간 초과(10분)')), 600000);
    sshProc.on('error', (e) => fail(new Error(`ssh 회수 실패: ${e.message}`)));
    outStream.on('error', (e) => fail(new Error(`로컬 파일 쓰기 실패: ${e.message}`)));
    sshProc.stderr.on('data', (d) => { if (sshErr.length < 4000) sshErr += d.toString('utf8'); });
    sshProc.stdout.on('data', (chunk) => {
      totalBytes += chunk.length;
      hash.update(chunk);
    });
    sshProc.stdout.pipe(outStream);

    let sshCode = null;
    let streamDone = false;
    const maybeFinish = () => {
      if (sshCode === null || !streamDone || settled) return;
      clearTimeout(timer);
      if (sshCode !== 0) return fail(new Error(`결과 내려받기 실패(${sshCode}): ${sshErr.slice(0, 300)}`));
      const 실제해시 = hash.digest('hex');
      if (실제해시 !== 기대해시 || totalBytes !== 기대바이트) {
        return fail(new Error(`무결성 불일치: 기대 ${기대해시}(${기대바이트}B) vs 실제 ${실제해시}(${totalBytes}B)`));
      }
      try {
        fs.renameSync(tmpOut, absOut);
      } catch (e) {
        return fail(new Error(`출력 파일 교체 실패: ${e.message}`));
      }
      settled = true;
      resolve({ path: absOut, sha256: 실제해시, bytes: totalBytes });
    };
    sshProc.on('close', (code) => { sshCode = code ?? 1; maybeFinish(); });
    outStream.on('finish', () => { streamDone = true; maybeFinish(); });
  });
}

/** 서버의 Remotion 캐시를 이 프로젝트에 그대로 쓸 수 있나 */
function 원격캐시사용여부(주소, 프로젝트폴더) {
  const pkgPath = path.join(프로젝트폴더, 'package.json');
  if (!fs.existsSync(pkgPath)) return false;
  const projPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const cacheRes = 원격실행(주소, `cat ${원격캐시경로}/package.json 2>/dev/null || echo "{}"`, { timeout: 20000 });
  if (cacheRes.status !== 0) return false;
  try { return 패키지호환여부(projPkg, JSON.parse(cacheRes.stdout)); } catch { return false; }
}

/** 이 PC의 Remotion으로 렌더한다. 임시 파일에 다 쓴 뒤에만 출력 자리를 바꾼다. */
function 로컬대체실행(옵션, 프로젝트폴더, 까닭) {
  const 까닭글 = String(까닭).replace(/\s+/g, ' ').slice(0, 400);
  process.stderr.write(`[일꾼렌더] 원격 렌더 불가(${까닭글}) → 로컬 Remotion으로 대체 실행\n`);
  const t0 = Date.now();
  const absOut = path.resolve(옵션.출력);
  const 임시 = `${absOut}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp.mp4`;
  const { cmd, args, cwd } = 로컬대체명령짓기({ ...옵션, 프로젝트폴더, 출력: 임시 });
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  try {
    // stdout은 결과 JSON만 내보내므로 Remotion 출력은 모두 stderr(2)로 보낸다.
    const r = spawnSync(cmd, args, { cwd, stdio: ['ignore', 2, 2], windowsHide: true, timeout: 옵션.타임아웃ms });
    if (r.error?.code === 'ETIMEDOUT') throw new Error(`로컬 Remotion 렌더 시간 초과(${Math.round(옵션.타임아웃ms / 1000)}초) — --타임아웃초로 늘릴 수 있다`);
    if (r.error) throw new Error(`로컬 Remotion 실행 실패: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`로컬 Remotion 렌더 실패(종료 ${r.status ?? r.signal})`);
    if (!fs.existsSync(임시) || fs.statSync(임시).size === 0) throw new Error('로컬 Remotion이 출력 파일을 만들지 않았다');
    const hash = crypto.createHash('sha256');
    const fd = fs.openSync(임시, 'r');
    const buf = Buffer.allocUnsafe(1 << 20);
    let bytes = 0;
    try {
      for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) { hash.update(buf.subarray(0, n)); bytes += n; }
    } finally { fs.closeSync(fd); }
    fs.renameSync(임시, absOut);
    console.log(JSON.stringify({
      ok: true, mode: 'render', worker: 'local-fallback', fallbackReason: 까닭글,
      seconds: Math.round((Date.now() - t0) / 1000), path: absOut, sha256: hash.digest('hex'), bytes,
    }, null, 2));
    return 0;
  } finally {
    // 막 멈춘 프로세스가 파일을 잠깐 쥐고 있을 수 있다 — 지우기 실패가 원래 오류를 가리지 않게 한다.
    try { fs.rmSync(임시, { force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write(`[일꾼렌더] 임시 파일을 못 지웠다: ${임시}(${e.message})\n`); }
  }
}

async function 실행(argv) {
  const 옵션 = 인자파싱(argv);
  if (옵션.점검) {
    await 서버점검(옵션.json);
    return 0;
  }
  const 프로젝트폴더 = 프로젝트폴더찾기(옵션.폴더);
  const 모드 = 옵션.목록 ? 'list' : 옵션.명령 ? 'cmd' : 'render';
  if (모드 !== 'render' || !옵션.로컬대체) return 원격으로(옵션, 프로젝트폴더, 모드);
  let 까닭 = 원격비활성까닭();
  if (!까닭) {
    try { return await 원격으로(옵션, 프로젝트폴더, 모드); } catch (e) { 까닭 = e.message; }
  }
  return 로컬대체실행(옵션, 프로젝트폴더, 까닭);
}

async function 원격으로(옵션, 프로젝트폴더, 모드) {
  const 주소 = await 일꾼서버.주소얻기({ 켜기: true });
  if (!주소) throw new Error('일꾼 서버를 켜지 못했다');

  const 작업ID = `r-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const t0 = Date.now();
  try {
    const 전송바이트 = await 프로젝트전송(주소, 프로젝트폴더, 작업ID, { 모드, 회수상대경로: 옵션.회수 });
    console.error(`[일꾼렌더] 전송 완료 ${(전송바이트 / 1048576).toFixed(2)}MiB → ${일꾼서버.서버이름}/${작업ID}`);

    // Remotion 캐시 호환성 확인
    const 캐시사용 = 원격캐시사용여부(주소, 프로젝트폴더);

    // props 파일 전송(필요 시)
    let 원격props = null;
    if (옵션.props) {
      const rawProps = fs.existsSync(옵션.props) ? fs.readFileSync(옵션.props, 'utf8') : 옵션.props;
      JSON.parse(rawProps); // JSON 문법 검증
      const pUp = 원격실행(주소, `cat > ${원격작업뿌리}/${작업ID}/_worker_props.json`, { input: rawProps, timeout: 30000 });
      if (pUp.status !== 0) throw new Error('props 전송 실패');
      원격props = '_worker_props.json';
    }

    const script = 원격렌더스크립트짓기({
      작업ID,
      모드,
      컴포지션: 옵션.컴포지션,
      동시: 옵션.동시,
      캐시사용,
      props파일: 원격props,
      오디오비트레이트: 옵션.오디오비트레이트,
      커스텀명령: 옵션.명령,
      회수상대경로: 옵션.회수,
    });
    console.error(`[일꾼렌더] 원격 실행 시작(모드=${모드}, 캐시=${캐시사용 ? '사용' : '설치'}, 동시=${옵션.동시})`);
    const run = 원격실행(주소, 'bash -s', { input: script, timeout: 옵션.타임아웃ms });
    if (run.stdout) process.stderr.write(run.stdout);
    if (run.stderr) process.stderr.write(run.stderr);
    if (run.status !== 0) throw new Error(`원격 실행 실패(종료 ${run.status})`);

    if (모드 === 'list' || (모드 === 'cmd' && !옵션.회수)) {
      return 0;
    }

    const m = /^@@RENDER_OK ([a-f0-9]{64}) (\d+)\r?$/m.exec(run.stdout || '');
    if (!m) throw new Error('원격 결과 표식(@@RENDER_OK)을 찾지 못했다');
    const 원격파일상대 = 모드 === 'render' ? 'out/worker-render.mp4' : 옵션.회수;
    const 회수결과 = await 결과회수(
      주소,
      `${원격작업뿌리.replace(/^~/, '$HOME')}/${작업ID}/${원격파일상대}`.replace('$HOME', `/home/runner`),
      옵션.출력,
      m[1],
      Number(m[2])
    );
    const 초 = Math.round((Date.now() - t0) / 1000);
    const 보고 = { ok: true, mode: 모드, worker: 일꾼서버.서버이름, seconds: 초, cacheUsed: 캐시사용, ...회수결과 };
    console.log(JSON.stringify(보고, null, 2));
    return 0;
  } finally {
    if (!옵션.유지) {
      원격실행(주소, 원격정리명령(작업ID), { timeout: 30000 });
    }
  }
}

module.exports = {
  셸따옴,
  안전상대경로,
  패키지호환여부,
  전송제외목록,
  전송제외이름,
  인자파싱,
  원격렌더스크립트짓기,
  프로젝트폴더찾기,
  프로젝트전송,
  원격실행,
  활성표식줄,
  버린작업치우기줄,
  원격정리명령,
  결과회수,
  원격캐시사용여부,
  원격작업뿌리,
  원격캐시경로,
  원격크롬경로,
  원격비활성까닭,
  로컬대체명령짓기,
  로컬대체실행,
  실행,
};

if (require.main === module) {
  실행(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((e) => {
    console.error(`\n🔴 [일꾼렌더] ${e.message}\n`);
    process.exitCode = 1;
  });
}
