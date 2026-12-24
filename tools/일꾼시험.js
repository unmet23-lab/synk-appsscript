#!/usr/bin/env node
'use strict';
/* 일꾼시험 — push 전 관련 시험을 이 PC 대신 일꾼 서버(tools/일꾼서버.js)에서 돈다(2026-11-26, 유호님 「네, 서버부터」).
 *
 * 왜: 여러 세션의 push 전 관련 시험이 이 PC에서 한꺼번에 돌아 15분 한도에 걸리곤 했다(관련시험.js 「자리」). 일꾼은 서울의 16코어 서버다.
 * 무엇을 돈다: push할 커밋(바로올리기의 계획.머리 = origin/master O 위에 내 변경만 얹은 커밋) 그대로. 공용 작업본의 남의 미커밋은 안 섞인다.
 *   CI처럼 CI=1로, 그 커밋의 tools/lib/관련시험몰이.cjs로 파일마다 돈다. 판정은 이 PC와 같은 관련시험.js 몰이판정이다.
 * 판정(관련시험.js 돌리기가 쓴다 — 파일마다 따로 가린다, 12-15):
 *   일꾼에서 통과한 파일 → 통과. 다만 서버가 정말로 보지 못한 시험(건너뛴 시험 · 윈도우 갈래나 크롬 · SYNK-talk이 없어 말없이 지나간 시험)은
 *   그 이름만 이 PC에서 돌고, 거기서 깨지면 깨짐이다(관련시험.js 이PC몫, Fable 설계 검토 11-26).
 *   일꾼에서 깨졌거나 한도(5분, 50파일 이상은 10분) 안에 못 끝난 파일 → 그 파일만 이 PC에서 다시 돌려 그 결과를 따른다
 *   (리눅스에서만 깨진 것으로 push를 막지 않는다 — CI가 다시 본다).
 *   일꾼을 못 씀(꺼 둠 · 열쇠 없음 · 서버를 못 켬 · 꾸러미 300MB 넘음 · SSH 실패 · 준비 실패 · 응답 끝 표가 없음) → 이 PC에서 돈다.
 * 끄기: SYNK_일꾼=끔. origin이 GitHub의 이 저장소(unmet23-lab/synk-appsscript)가 아니면 쓰지 않는다(시험의 가짜 저장소).
 *
 *   node tools/일꾼시험.js --자동 <시험 파일…>   개발 시험을 동등성 확인 후 나눈다. 작은 묶음과 준비 불가 시 PC에서 실행한다.
 *   node tools/일꾼시험.js <시험 파일…> [--커밋 <rev>]   일꾼과 PC 전용 시험 모두 지정한 커밋(기본 HEAD)에서 확인한다.
 *   node tools/일꾼시험.js --작업본 <시험 파일…> [--원격전용]   커밋 안 한 작업본을 켜진 서버의 개발 자리에서 돈다(못 쓰면 이 PC, 아래 「개발 중 작업본 시험」).
 */
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const 꾸러미한도 = 300 << 20;
// 16 vCPU에 자리 셋이다. 12-24에 32 vCPU에서 줄이고 잰 값: 시험 343개 파일이 혼자 돌면 253초, 두 묶음이 함께 돌면 저마다 354초였고 새로 깨진 시험은 없었다.
const 동시 = 10;
const 자리기다림초 = 120;  // 서버 자리 셋이 다 차 있으면 이만큼만 기다리고 이 PC로 돌린다
const 서버한도초 = 300;
const 대형한도초 = 600;    // 큰 묶음이 5분에 끊겨 PC에서 처음부터 다시 실행되는 경우를 줄인다.
// 비로그인 SSH 셸은 배포판의 cargo를 먼저 찾는다. 일꾼서버.js가 준비한 툴체인만
// 두 시험 셸에서 우선하고 패키지를 내려받는 CARGO_HOME은 실행 계정의 것을 유지한다.
// 설치 도중에는 프록시만 있을 수 있다. 자동 설치 없이 두 실행 파일이 모두 동작할 때만 전환한다.
const 원격러스트 = `if [ -x "/opt/synk-worker/rust/cargo/bin/cargo" ] && [ -x "/opt/synk-worker/rust/cargo/bin/rustc" ] && [ -r "/opt/synk-worker/rust/rustup/settings.toml" ] && (
  export RUSTUP_HOME="/opt/synk-worker/rust/rustup" RUSTUP_AUTO_INSTALL=0
  "/opt/synk-worker/rust/cargo/bin/cargo" --version && "/opt/synk-worker/rust/cargo/bin/rustc" --version
) >/dev/null 2>&1; then
  export RUSTUP_HOME="/opt/synk-worker/rust/rustup"
  export PATH="/opt/synk-worker/rust/cargo/bin:$PATH"
fi`;
const 환경셈초 = 150;      // 시험.sh가 몰이 뒤 이 PC가 봐야 할 파일과 시험을 셈하는 한도(120초)에 여유를 더한 것
const 읽기셈초 = 30;       // 시험.sh가 그 뒤 시험별 읽음(CI 희소 체크아웃 대조용, 12-07)을 묶는 한도(25초)에 여유를 더한 것
const 설치초 = 300;        // 자리의 npm ci(꾸러미 잠금이 바뀌었을 때) 몫
const 마감여유초 = 60;     // 서버 마감과 SSH 한도 사이 — 결과를 보내는 몫(시험.sh가 gzip해 보낸다 — 30 MiB TAP이 수 MiB로 줄어 2 Mbps에서도 수십 초 안)
const 우리저장소 = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)unmet23-lab\/synk-appsscript(?:\.git)?\/?$/i;
const 열쇠 = path.join(os.homedir(), '.ssh', 'synk_worker');

function git(root, args, 옵션 = {}) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 120000, ...옵션 });
}

// 임시 클론에서 파일을 쓰는 명령에만 적용한다. 시험 프로세스나 저장소 설정에는 전달하지 않는다.
function 격리Git인자(폴더, args, env, 플랫폼 = process.platform, 코어 = os.availableParallelism?.() ?? 1, 실행 = git) {
  if (플랫폼 !== 'win32' || !['checkout', 'sparse-checkout'].includes(args[0]) ||
      require('./lib/ego차례.js').가드꺼짐(env)) return args;
  // 동시 쓰기는 가용 코어의 1/4 이내로 제한한다. 명시된 로컬 상한도 넘지 않는다.
  const 상한 = env.SYNK_LOCAL_TEST_CONCURRENCY == null ? 5 : require('./lib/관련시험몰이.cjs').로컬상한(env, 플랫폼);
  const 수 = Math.min(5, Math.floor(코어 / 4), 상한);
  if (!Number.isInteger(수) || 수 < 2) return args;
  // 명시된 Git 설정을 우선한다. 조회 실패 때도 원래 명령을 보낸다.
  const 설정 = 실행(폴더, ['config', '--get', 'checkout.workers'], { env, timeout: 5000 });
  if (설정.status !== 1 || 설정.error || 설정.stderr) return args;
  return ['-c', 'checkout.workers=' + 수, ...args];
}

/** origin 주소가 GitHub의 이 저장소인가 — 다른 호스트의 같은 이름은 아니다. */
const 우리저장소인가 = (url) => 우리저장소.test(String(url || '').trim());

/** 쓸 수 있나 — 못 쓰면 까닭 글, 쓰면 null. 네트워크를 부르지 않는다. */
function 못쓰는까닭(root, 원격 = 'origin') {
  if (process.env.SYNK_일꾼 === '끔') return 'SYNK_일꾼=끔';
  if (!fs.existsSync(열쇠)) return '이 PC에 일꾼 열쇠가 없다';
  const url = (git(root, ['remote', 'get-url', 원격]).stdout || '').trim();
  if (!우리저장소인가(url)) return 'origin이 GitHub의 이 저장소가 아니다';
  return null;
}

// 준비와 시험은 첫 git부터 공유 잠금을 쥔다. 정리는 배타 잠금과 구판의 자리 셋을 잡고 다른 셸의 작업도 확인한다.
// 이미 끝난 좀비는 묶음을 쓰지 못한다. 잠금이나 조회가 실패하면 정리는 다음 올리기로 미룬다.
// 이 명령은 ssh의 인자로 간다(stdin은 꾸러미가 쓴다). Windows ssh는 원격 명령을 약 8KB에서 자르므로(12-03 실측 8,100자 통과,
// 8,300자부터 bash -c 「unexpected EOF」) 정리 도구는 압축해 base64로 넣고 유휴 확인은 한 번만 적는다. 길이는 일꾼시험 시험이 8,000바이트 아래로 묶는다.
function 올리기명령(작업) {
  const 유휴확인 = `tasks=$(ps -eo stat= -o comm= -o args=) && [ -n "$tasks" ] || exit 1
    printf '%s\\n' "$tasks" | awk '
      $1 ~ /^[ZX]/ {next}
      $2 ~ /^git(-|$)/ {busy=1}
      ($2 ~ /^node(js)?(-MainThread)?$/ || $3 ~ "(^|/)node(js)?$") && /(--test([=[:space:]]|$)|관련시험몰이[.]cjs|[.]test[.][cm]?js([[:space:]]|$))/ {busy=1}
      END {exit busy ? 1 : 0}
    '`;
  const 치우기 = fs.readFileSync(path.join(__dirname, '일꾼', '임시묶음.py'), 'utf8').replace(/\r\n/g, '\n');
  // -c 아래에서 exec하면 __name__은 "__main__", sys.argv는 지금처럼 ['-c', 저장소, 유휴 확인]이다.
  const 압축 = zlib.deflateSync(Buffer.from(치우기, 'utf8'), { level: 9 }).toString('base64');
  const 풀어돌리기 = `import base64,zlib;exec(zlib.decompress(base64.b64decode("${압축}")))`;
  return `
if [ -d ~/slot ]; then
  (
    flock -n 6 && flock -n 7 && flock -n 8 && flock -n 9 || exit 0
    idle=${홑따옴(유휴확인)}
    (eval "$idle") || exit 0
    packdir=~/repo/.git/objects/pack
    for pack in "$packdir"/tmp_pack_* "$packdir"/.synk-worker-pack-*; do
      [ ! -L "$pack" ] || continue
      case "\${pack##*/}" in
        tmp_pack_*) [ -f "$pack" ] || continue ;;
        .synk-worker-pack-full-tmp_pack_*) ;;
        .synk-worker-pack-*) [ -d "$pack" ] && [ -f "$pack/.synk-worker-pack-v1" ] || continue ;;
      esac
      python3 -c ${홑따옴(풀어돌리기)} "$HOME/repo/.git" "$idle" || (eval "$idle") || exit 0
      break
    done
    find ~/jobs -maxdepth 1 -regextype posix-extended -regex '.*/[0-9]{13}-[0-9]+-[0-9a-f]{6}([.]bundle|[.]tap|[.]d)' -mmin +120 -exec rm -rf {} +
    n=$(date +%s%3N)
    git -C ~/repo for-each-ref --format='%(refname:lstrip=2)' refs/synk-worker/ | while read -r j; do
      t=\${j%%-*}; case $t in ''|*[!0-9]*) continue ;; esac
      [ $((n - t)) -gt 7200000 ] && git -C ~/repo update-ref -d "refs/synk-worker/$j"
    done
  ) 6>>~/slot/.maintenance.lock 7>>~/slot/0.lock 8>>~/slot/1.lock 9>>~/slot/2.lock
fi
mkdir -p ~/jobs && cat > ~/jobs/${홑따옴(작업)}.bundle
rc=$?
disk=~/jobs; [ -d "$disk" ] || disk=$HOME
LC_ALL=C df -B1 --output=avail "$disk" | awk 'NR == 2 && $1 ~ /^[0-9]+$/ {print "@@free-bytes", $1}'
exit "$rc"`;
}

function 올리기응답(p, 경고 = console.warn) {
  const 오류 = [];
  for (const 줄 of String(p.stderr || '').split(/\r?\n/)) {
    if (줄.startsWith('[일꾼] 임시 팩 복구 대기. ')) 경고(줄);
    else 오류.push(줄);
  }
  const 여유 = /^@@free-bytes (\d+)\r?$/m.exec(String(p.stdout || ''));
  if (여유 && Number(여유[1]) < 5_000_000_000) 경고('[일꾼] 경고: 서버 디스크 여유가 5GB 미만입니다.');
  if (p.status !== 0) return { 못씀: `꾸러미를 못 올렸다 — ${String(오류.join('\n').trim() || p.error?.code || '').slice(0, 160)}` };
  return null;
}

/** 머리 커밋의 꾸러미를 새 작업 이름으로 만들어 일꾼 서버의 ~/jobs에 올린다 → { 작업 } 또는 { 못씀: 까닭, 늘못씀? }.
 *  늘못씀: 다시 올려도 같다(꾸러미가 너무 크다). 올림: ssh를 부르는 함수(시험이 끼운다). */
function 꾸러미올리기({ root, 머리, 바탕, 주소, ssh인자, 올림 = spawnSync }) {
  const 작업 = `${Date.now()}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  const 참조 = `refs/synk-worker/${작업}`;
  const 파일 = path.join(os.tmpdir(), `synk-일꾼-${작업}.bundle`);
  // 머리가 바탕 그 자체면(이미 origin에 있는 커밋) 빈 꾸러미가 되지 않게 부모를 뺀다
  const 뺄것 = 머리 === 바탕 ? `${바탕}~1` : 바탕;
  try {
    if (git(root, ['update-ref', 참조, 머리]).status !== 0) return { 못씀: '꾸러미 참조를 못 만들었다' };
    let b;
    try { b = git(root, ['bundle', 'create', '-q', 파일, 참조, `^${뺄것}`]); }
    finally {
      const d = git(root, ['update-ref', '-d', 참조]);
      if (d.status !== 0) console.error(`[일꾼] 임시 참조 ${참조}를 못 지웠다 — git update-ref -d ${참조}`);
    }
    if (b.status !== 0) return { 못씀: `꾸러미를 못 만들었다 — ${(b.stderr || '').trim().slice(0, 160)}` };
    const 크기 = fs.statSync(파일).size;
    if (크기 > 꾸러미한도) return { 못씀: `꾸러미가 ${Math.round(크기 / 1048576)}MB라 이 PC에서 돈다`, 늘못씀: true };
    const up = 올림('ssh', [...ssh인자(주소), 올리기명령(작업)],
      { input: fs.readFileSync(파일), windowsHide: true, timeout: 10 * 60e3, maxBuffer: 1 << 20 });
    return 올리기응답(up) || { 작업 };
  } finally {
    try { fs.rmSync(파일, { force: true }); } catch { /* 이미 없다 */ }
  }
}

/** 준비가 돌려주는 실행 — 첫 판은 준비가 올린 꾸러미로 돌고, 그 뒤 판은 꾸러미를 새로 올려 돈다(12-18).
 *  시험.sh는 끝날 때(되돌림이어도) 꾸러미를 지우므로, 관련시험.js가 일꾼이 되돌았을 때 한 번 더 도는 판은 새 꾸러미가 있어야 한다.
 *  다시 올리는 데 든 초는 그 판의 초에 더한다. 올리기(): { 작업 } | { 못씀 } · 돌기(입력, 작업): 실행의 답 — 시험이 끼운다. */
function 판마다꾸러미({ 작업, 올리기, 돌기 }) {
  let 쓴 = false;
  return (입력) => {
    let 이번 = 작업, 올린초 = 0;
    if (쓴) {
      const 시작 = Date.now();
      let 새;
      try { 새 = 올리기(); } catch (e) { 새 = { 못씀: e.message }; }
      올린초 = Math.round((Date.now() - 시작) / 1000);
      if (!새 || !새.작업) return { 되돌림: `꾸러미를 다시 올리지 못했다 — ${(새 && 새.못씀) || '까닭 모름'}` };
      이번 = 새.작업;
    }
    쓴 = true;
    const r = 돌기(입력, 이번);
    return 올린초 && r && Number.isFinite(r.초) ? { ...r, 초: r.초 + 올린초 } : r;
  };
}

/** 일꾼을 켜고 꾸러미를 올린다 → { 실행(입력), 한도ms } 또는 { 못씀: 까닭, 늘못씀? }. 머리는 바탕의 자손이고, 바탕은 GitHub origin에 있는 커밋이어야 한다.
 *  늘못씀: 이 PC에서는 다시 해도 일꾼을 못 쓴다(꺼 둠 · 열쇠 없음 · 다른 저장소 · 너무 큰 꾸러미) — 관련 시험은 그때 이 PC에서 다 돈다.
 *  그 밖의 못씀(서버를 못 켬 · 멎음 · 올리기 실패)은 git-publish-core가 관련시험.js에 일꾼못씀으로 넘겨, 이 PC가 한도 안에 다 돌 수 없는 판이면 시작하지 않고 멈춘다(12-18). */
async function 준비({ root, 머리, 바탕, 원격 = 'origin', 켜기기다림초 = 150 }) {
  if (require('./lib/일꾼PC우선.cjs').PC우선()) return { 못씀: '이 PC에서 우선 실행하도록 설정됨', 늘못씀: true };
  const 까닭 = 못쓰는까닭(root, 원격);
  if (까닭) return { 못씀: 까닭, 늘못씀: true };
  const 서버 = require('./일꾼서버.js');
  const 시작 = Date.now();
  let 상세;
  try { 상세 = await 서버.주소얻기상세({ 켜기: true, 최대기다림초: 켜기기다림초 }); } catch (e) { return { 못씀: `서버 확인 실패 — ${e.message}` }; }
  const 주소 = 상세 && 상세.주소;
  // 멎음과 스팟 자리 없음을 갈라 할 일까지 적는다 — 「스팟 자리 없음」은 서버가 실제로 켜지지 않았을 때만 쓴다(일꾼서버.못씀글)
  if (!주소) return { 못씀: 서버.못씀글(상세) };
  const 올리기 = () => 꾸러미올리기({ root, 머리, 바탕, 주소, ssh인자: 서버.ssh인자 });
  const 첫 = 올리기();
  if (!첫.작업) return 첫;
  const 준비초 = Math.round((Date.now() - 시작) / 1000);
  return { 주소, 작업: 첫.작업, 머리, 준비초, 한도ms: 서버한도초 * 1000,
    대형한도ms: require('./lib/ego차례.js').가드꺼짐(process.env) ? 서버한도초 * 1000 : 대형한도초 * 1000,
    실행: 판마다꾸러미({ 작업: 첫.작업, 올리기, 돌기: (입력, 작업) => 실행({ ...입력, 주소, 작업, 머리, ssh인자: 서버.ssh인자 }) }) };
}

const b64 = (줄들) => Buffer.from(줄들.join('\n'), 'utf8').toString('base64');
const 홑따옴 = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** 일꾼에서 한 판 → { 몰이, 장부글, taps, 초 } 또는 { 되돌림: 까닭 }(시험이 안 돌았다 — 이 PC에서 돈다).
 *  서버는 그 커밋의 tools/lib/관련시험몰이.cjs로 돈다. 판정은 관련시험.js 일꾼으로가 이 PC와 같은 몰이판정으로 한다.
 *  희소읽기: 거짓이면(SYNK_희소읽기=끔) 서버도 읽기 기록기를 붙이지 않고 읽음을 묶지 않는다(SPARSE_TRACE=0, 12-07 GA4).
 *  돌림: ssh를 부르는 함수(시험이 끼운다). */
function 실행({ 주소, 작업, 머리, ssh인자, 시험, 이PC전용 = [], 새파일 = [], 한도ms, 희소읽기 = process.env.SYNK_희소읽기 !== '끔', 돌림 = spawnSync }) {
  const 한도초 = Math.max(30, Math.min(시험.length >= 50 ? 대형한도초 : 서버한도초, Math.floor(한도ms / 1000)));
  // SSH 한도 = 자리 기다림 · 설치 · 시험 · 몰이 끝 기다림 · 환경 셈 · 여유. 서버는 그보다 마감여유초 앞의 마감(DEADLINE, 스크립트 시작부터 초) 안에서
  // 설치 · 시험 · 환경 셈 한도를 줄여 결과가 SSH 한도 전에 닿게 한다(일꾼몰이-6 GA2 · -7 GA3)
  const ssh한도초 = 자리기다림초 + 설치초 + 한도초 + 60 + 환경셈초 + 읽기셈초 + 마감여유초;
  const 머리말 = [`JOB=${홑따옴(작업)}`, `HEAD_SHA=${홑따옴(머리)}`, `TESTS_B64=${홑따옴(b64(시험))}`,
    `PC_TESTS_B64=${홑따옴(b64(이PC전용.map((p) => p.replace(/\\/g, '/'))))}`,
    `NEW_JSON=${홑따옴(JSON.stringify(새파일))}`, `CONC=${동시}`, `LIMIT=${한도초}`, `SLOT_WAIT=${자리기다림초}`, `DEADLINE=${ssh한도초 - 마감여유초}`, `SPARSE_TRACE=${희소읽기 ? 1 : 0}`].join('\n');
  const 규칙 = fs.readFileSync(path.join(__dirname, 'lib', '일꾼자리희소.txt'), 'utf8').replace(/\r\n/g, '\n');
  const 셸글 = (이름) => fs.readFileSync(path.join(__dirname, '일꾼', 이름), 'utf8').replace(/\r\n/g, '\n');
  const 글 = [`LEGACY_SPARSE_B64=${홑따옴(b64([규칙]))}`, 원격러스트, 셸글('자리.sh'), 셸글('시험.sh')].join('\n');
  const 시작 = Date.now();
  const p = 돌림('ssh', [...ssh인자(주소), 'bash -s'], { input: `${머리말}\n${글}`, encoding: 'utf8', windowsHide: true, timeout: ssh한도초 * 1000, maxBuffer: 256 << 20 });
  return 응답읽기(p, Math.round((Date.now() - 시작) / 1000));
}

/** ssh 결과 → { 몰이, 장부글, taps, 환경, 못본, 초 } 또는 { 되돌림 }. 환경: 서버가 그 커밋에서 셈한 「서버에 없는 준비물이나 윈도우 갈래에 기대는 파일」(못 셈이면 null).
 *  못본: 서버가 그 커밋에서 셈한 「통과했지만 리눅스라서 말없이 지나간 시험」(tools/lib/서버못본시험.cjs, 못 셈이면 없다).
 *  되돌림(이 PC에서 돈다): SSH가 0으로 끝나지 않음 · 「@@결과 N」 줄이 없음 · 그 뒤가 자료 한 줄과 끝 표 「@@끝」이 아님 · 자료를 못 읽음 · N이 200번대(준비 실패).
 *  N은 몰이의 종료 코드다. 124는 바깥 timeout이 몰이를 끊은 것이라 시간 넘김으로 넘긴다. 그 밖의 판정은 몰이판정이 장부로 한다. */
function 응답읽기(p, 초) {
  const 출력 = String(p.stdout || '').replace(/\r\n/g, '\n');
  const 마지막 = String(p.stderr || '').trim().split('\n').slice(-1)[0]?.slice(0, 160) || '';
  const 덧 = 마지막 ? ` — ${마지막}` : '';
  if (p.error || p.status !== 0) return { 되돌림: `일꾼 접속이 끝까지 가지 않았다(${p.error?.code || `ssh ${p.status}`})${덧}` };
  const m = /^@@결과 (\d+)$/m.exec(출력);
  if (!m) return { 되돌림: `일꾼 응답에 결과 줄이 없다${덧}` };
  const 코드 = Number(m[1]);
  if (코드 >= 200) return { 되돌림: `일꾼 준비 실패 ${코드}${덧}` };
  const 뒤 = 출력.slice(m.index + m[0].length).replace(/^\n/, '').split('\n');
  if (뒤.length !== 3 || 뒤[1] !== '@@끝' || 뒤[2] !== '') return { 되돌림: `일꾼 응답이 자료 한 줄과 끝 표로 끝나지 않았다${덧}` };
  let 자료;
  try { 자료 = JSON.parse(zlib.gunzipSync(Buffer.from(뒤[0], 'base64'), { maxOutputLength: 1 << 30 }).toString('utf8')); } catch { return { 되돌림: `일꾼 응답 자료를 읽지 못했다${덧}` }; }
  const 환경꼴 = 자료 && (자료.환경 === undefined || 자료.환경 === null || (Array.isArray(자료.환경) && 자료.환경.every((x) => typeof x === 'string')));
  if (!자료 || typeof 자료 !== 'object' || (자료.장부 !== null && typeof 자료.장부 !== 'string') || !자료.taps || typeof 자료.taps !== 'object' || !환경꼴) {
    return { 되돌림: `일꾼 응답 자료의 꼴이 다르다${덧}` };
  }
  const 몰이 = 코드 === 124 ? { status: null, error: { code: 'ETIMEDOUT' } } : { status: 코드, signal: null };
  const 읽음 = 읽음꼴(자료.읽음) ? 자료.읽음 : null;
  return { 몰이, 장부글: 자료.장부, taps: 자료.taps, 환경: Array.isArray(자료.환경) ? 자료.환경 : null, ...(못본꼴(자료.못본) ? { 못본: 자료.못본 } : {}), ...(읽음 ? { 읽음 } : {}), 초 };
}

/** { 시험: { 무늬: [이름 무늬] } | { 전체: 까닭 } } 꼴인가. 꼴이 다르면 받지 않는다 — 관련시험.js가 환경의 파일을 통째로 돈다. */
function 못본꼴(값) {
  return Boolean(값 && typeof 값 === 'object' && !Array.isArray(값) && Object.values(값).every((v) => v && typeof v === 'object' &&
    (typeof v.전체 === 'string' || (Array.isArray(v.무늬) && v.무늬.length > 0 && v.무늬.every((x) => typeof x === 'string')))));
}

/** 서버가 그 커밋의 tools/lib/희소읽기.cjs 시험읽음으로 묶은 시험별 읽음(12-07) — { 읽음, 인자: { 시험: [경로] }, 본: [시험] }.
 *  꼴이 다르면 받지 않는다(null). 시험 결과는 그대로 쓰고, 관련시험.js 돌리기가 그 시험들의 희소 읽기를 못 봄으로 적는다. */
function 읽음꼴(값) {
  const 표 = (x) => x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).every((v) => Array.isArray(v) && v.every((p) => typeof p === 'string'));
  return Boolean(값 && typeof 값 === 'object' && 표(값.읽음) && 표(값.인자) && Array.isArray(값.본) && 값.본.every((p) => typeof p === 'string'));
}

// 사본의 .git에 복사해 시험 Node 프로세스에만 미리 읽힌다. 외부 준비물을 명시적으로 부르는 길은 그대로 쓴다.
function PC모듈경계() {
  const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
  const { fileURLToPath } = require('node:url');
  const 사본 = path.dirname(__dirname), 상위 = [];
  for (let p = path.dirname(사본); ; p = path.dirname(p)) {
    상위.push(path.join(p, 'node_modules'));
    if (p === path.dirname(p)) break;
  }
  const 안 = (부모, 파일) => {
    const r = path.relative(부모, 파일);
    return !path.isAbsolute(r) && r !== '..' && !r.startsWith('..' + path.sep);
  };
  // require.resolve(..., {paths:[사본, Codex 런타임]})도 사본 위를 뛰어넘어 다음 명시적 위치를 확인한다.
  const 탐색 = Module._nodeModulePaths;
  Module._nodeModulePaths = function (from) {
    return 탐색.call(this, from).filter((p) => !상위.some((dir) => path.relative(dir, p) === ''));
  };
  Module.registerHooks({ resolve(spec, context, next) {
    const 결과 = next(spec, context);
    if (!결과.url.startsWith('file:')) return 결과;
    const 파일 = fileURLToPath(결과.url);
    if (안(사본, 파일)) return 결과;
    const 이름 = /^(@[^/]+\/[^/]+|[\w-][^/:]*)(?:\/|$)/.exec(spec)?.[1];
    // ESM은 CommonJS 탐색 경로를 쓰지 않는다. 상위 node_modules가 패키지에 연결한 심볼릭 링크도 확인한다.
    if (상위.some((dir) => {
      if (안(dir, 파일)) return true;
      if (!이름) return false;
      try { return 안(fs.realpathSync(path.join(dir, 이름)), 파일); } catch { return false; }
    })) {
      const e = Error(`임시 사본에 설치되지 않은 상위 작업본 패키지: ${spec}`);
      e.code = [...context.conditions].includes('require') ? 'MODULE_NOT_FOUND' : 'ERR_MODULE_NOT_FOUND';
      throw e;
    }
    return 결과;
  } });
}

/** 강제 종료돼도 다음 번에 회수할 수 있도록 빈 사본 옆에 소유 표식을 먼저 쓴다. */
function PC사본빌리기(원본) {
  const tmp = path.join(원본, '.tmp');
  fs.mkdirSync(tmp, { recursive: true });
  if (fs.realpathSync(tmp) !== tmp) throw Error('PC 시험 임시 폴더가 작업본 밖을 가리킨다');
  const 접미 = '.owner.json';
  const 회수 = (사본, 내표) => {
    const 표 = 사본 + 접미;
    const 상태 = fs.lstatSync(표);
    if (!상태.isFile() || 상태.nlink !== 1 || 상태.size > 4096) throw Error('PC 시험 소유 표식을 확인할 수 없다');
    if (!내표 && Date.now() - 상태.mtimeMs < 24 * 60 * 60e3) return;
    const 글 = fs.readFileSync(표, 'utf8'), 주인 = JSON.parse(글);
    if (주인.도구 !== '일꾼시험-PC' || 주인.호스트 !== os.hostname() || 주인.사본 !== 사본 ||
      !Number.isSafeInteger(주인.pid) || 주인.pid < 1 || (내표 && 글 !== 내표)) throw Error('PC 시험 사본의 주인이 다르다');
    if (!내표) {
      try { process.kill(주인.pid, 0); return; } catch (e) { if (e.code !== 'ESRCH') return; }
    }
    const d = fs.lstatSync(사본, { bigint: true });
    if (!d.isDirectory() || fs.realpathSync(사본) !== 사본 || (!내표 && !d.ino) ||
      String(d.dev) !== 주인.dev || String(d.ino) !== 주인.ino || String(d.birthtimeNs) !== 주인.생성ns) {
      throw Error('PC 시험 사본의 정리 경로가 달라졌다');
    }
    fs.rmSync(사본, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    fs.unlinkSync(표);
  };
  for (const 이름 of fs.readdirSync(tmp)) {
    if (!/^worker-pc-[a-zA-Z0-9]{6}[.]owner[.]json$/.test(이름)) continue;
    try { 회수(path.join(tmp, 이름.slice(0, -접미.length))); } catch { /* 남의 표식, 바뀐 경로, 사용 중인 파일은 보존한다 */ }
  }
  const 사본 = fs.mkdtempSync(path.join(tmp, 'worker-pc-'));
  const d = fs.lstatSync(사본, { bigint: true });
  const 내표 = JSON.stringify({ 도구: '일꾼시험-PC', 호스트: os.hostname(), pid: process.pid, 사본,
    dev: String(d.dev), ino: String(d.ino), 생성ns: String(d.birthtimeNs) });
  try { fs.writeFileSync(사본 + 접미, 내표, { flag: 'wx', mode: 0o600 }); }
  catch (e) { fs.rmdirSync(사본); throw e; }
  return { 사본, 반납: () => 회수(사본, 내표) };
}

/** PC 전용 시험도 지정한 커밋의 소스로 실행한다. 별도 .git을 둬 공용작업본()이 이 임시 사본을 가리킨다. */
function PC커밋시험(root, 머리, 시험) {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(머리)) throw Error('PC 시험에 확정된 커밋 해시가 필요하다');
  const 원본 = fs.realpathSync(root);
  const { 사본, 반납 } = PC사본빌리기(원본);
  // 훅에서 부른 경우에도 git이 원래 작업본/Git 색인을 향하지 않게 한다.
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_|^NODE_(?:OPTIONS|PATH)$/i.test(k)) delete env[k];
  delete env.NODE_TEST_CONTEXT;
  // 독립 클론으로 들어가기 전에 원래 작업본에서 형제 저장소를 찾는다.
  if (!env.SYNK_TALK_ROOT && 시험.includes('tests/synk-id-provision-guard.test.cjs')) {
    env.SYNK_TALK_ROOT = require('../.claude/hooks/lib/형제저장소.js').형제경로(원본);
  }
  const 확인 = (p, 단계) => {
    if (p.status !== 0 || p.error) throw Error(`PC 시험 ${단계} 실패 — ${(p.error?.message || String(p.stderr || '').trim()).slice(-500)}`);
    return p.stdout;
  };
  const git실행 = (args, opts) => 확인(git(사본, 격리Git인자(사본, args, env), { env, timeout: 600000, ...opts }), args[0]);
  try {
    git실행(['clone', '-q', '--shared', '--no-checkout', '--single-branch', '--no-tags', '--', 원본, '.']);
    git실행(['config', 'core.longpaths', 'true']);
    git실행(['config', 'core.hooksPath', path.join(사본, '.git', '빈훅')]);
    git실행(['update-ref', '--no-deref', 'HEAD', 머리]);
    git실행(['update-ref', 'refs/remotes/origin/master', 머리]);
    const 규칙파일 = 'tools/lib/일꾼자리희소.txt';
    const 커밋규칙 = (폴더, 판) => {
      const 객체 = 확인(git(폴더, ['ls-tree', '--format=%(objectname)', 판, '--', 규칙파일], { env }), `${판} 희소 규칙 조회`).trim();
      return 객체 ? 확인(git(폴더, ['cat-file', 'blob', 객체], { env }), `${판} 희소 규칙 읽기`) : undefined;
    };
    // 두 커밋의 트리를 모두 읽었고 양쪽에 파일이 없을 때만 전부 꺼낸다.
    const 규칙 = 커밋규칙(사본, 머리) ?? 커밋규칙(path.resolve(__dirname, '..'), 'HEAD');
    if (규칙 === undefined) git실행(['sparse-checkout', 'disable']);
    else git실행(['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 규칙.replace(/\r\n/g, '\n') });
    git실행(['checkout', '--detach', '-q', 머리]);

    const 설치 = ['.'];
    if (시험.some((p) => path.posix.basename(p.replace(/\\/g, '/')) === 'hermes-synk-validation-data.test.cjs')) 설치.push('영상');
    for (const 상대 of 설치) {
      const cwd = path.join(사본, 상대);
      const 패키지 = fs.existsSync(path.join(cwd, 'package.json')), 잠금 = fs.existsSync(path.join(cwd, 'package-lock.json'));
      if (!패키지 && !잠금) continue;
      if (!패키지 || !잠금) throw Error(`PC 시험 ${상대}에 package.json과 package-lock.json이 함께 있어야 한다`);
      const args = ['ci', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund'];
      const npmcli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
      const node로 = fs.existsSync(npmcli);
      if (node로) args.unshift(npmcli);
      확인(spawnSync(node로 ? process.execPath : 'npm', args, { cwd, env, shell: !node로 && process.platform === 'win32', windowsHide: true, encoding: 'utf8', timeout: 600000 }), `npm ci ${상대}`);
    }
    const 실행글 = `
      const fs = require('node:fs'), 관련 = require('./tools/관련시험.js');
      const 시험 = JSON.parse(fs.readFileSync(0, 'utf8'));
      const 결과 = 관련.돌리기({root: process.cwd(), 시험, 워크트리: true, 자리: false});
      fs.writeFileSync(process.argv[1], JSON.stringify(결과));`;
    const 결과 = path.join(사본, '.git', 'worker-pc-result.json');
    const 경계 = path.join(사본, '.git', 'worker-pc-modules.cjs');
    fs.writeFileSync(경계, `'use strict';\n(${PC모듈경계.toString()})();\n`);
    const 시험환경 = { ...env, NODE_OPTIONS: '--no-global-search-paths --require=' + JSON.stringify(경계.split(path.sep).join('/')) };
    확인(spawnSync(process.execPath, ['-e', 실행글, 결과], { cwd: 사본, env: 시험환경, input: JSON.stringify(시험),
      windowsHide: true, encoding: 'utf8', timeout: 17 * 60e3 }), '실행');
    return JSON.parse(fs.readFileSync(결과, 'utf8'));
  } finally {
    // Windows의 EBUSY · EPERM 등으로 지우지 못해도 이미 얻은 결과나 원래 오류를 덮지 않는다. 남은 사본은 하루 뒤 다음 실행이 회수한다.
    try { 반납(); } catch (e) {
      process.stderr.write(`[일꾼] 경고: PC 시험 임시 사본을 치우지 못했다 (${사본}) — ${e.code || e.message}\n`);
    }
  }
}

// ── 격리 사본 재실행(12-07 3차 GA1) ───────────────────────────────────────────────
// push가 거절돼 다시 쌓은 커밋(또는 작업본이 origin보다 뒤처진 첫 판의 올릴 커밋)에서 읽기 기록이 낡은 시험을, 일꾼을 못 쓸 때 이 PC의
// 임시 사본에서 그 커밋 그대로 다시 돈다. 사본은 os.tmpdir() 아래에 둔다 — 작업본(.tmp)에 두면 .gitignore가 없는 저장소의 git status를 더럽힌다.
// 같은 올리기 안의 재시도는 사본 하나를 다시 쓰고(커밋만 갈아 꺼낸다), 올리기가 끝나면 닫기로 치운다.

const 격리흐름 = ['syntax-check', 'wide-tests', 'conditional-qa'];

/** 사본에서 git을 부를 환경 — 훅에서 불러도 원래 작업본 · 색인을 가리키지 않게 저장소 지정 GIT_* 를 뺀다. */
function 격리환경() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX|NAMESPACE|CEILING_DIRECTORIES)$/i.test(k)) delete env[k];
  }
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function 격리기본경고(사유) {
  process.stderr.write('[일꾼] 격리 사본을 기본 임시 폴더에 만든다 (' + 사유 + ')\n');
  return null;
}

// 별도 SSD를 검증해 등록한 PC만 사용한다. 경로가 바뀌거나 용량이 부족하면 종전 임시 폴더에 만든다.
function 격리전용부모(원본, env, { 플랫폼 = process.platform, 기본 = os.tmpdir(), 파일 = fs } = {}) {
  if (플랫폼 !== 'win32' || !env.LOCALAPPDATA || require('./lib/ego차례.js').가드꺼짐(env)) return null;
  const win = path.win32;
  let 표;
  try { 표 = JSON.parse(파일.readFileSync(win.join(env.LOCALAPPDATA, 'synk', 'isolated-test-root.json'), 'utf8')); }
  catch (e) { return e.code === 'ENOENT' ? null : 격리기본경고('등록 정보 읽기 실패'); }
  try {
    const p = 표.dir;
    if (표.version !== 1 || typeof p !== 'string' || !/^[A-Za-z]:\\/.test(p) || win.dirname(p) === p ||
        win.parse(p).root.toLowerCase() === win.parse(기본).root.toLowerCase() ||
        파일.realpathSync.native(p) !== p) return 격리기본경고('등록 경로 불일치');
    const 상대 = win.relative(원본, p);
    if (!win.isAbsolute(상대) && !상대.startsWith('..\\')) return 격리기본경고('원본과 경로 겹침');
    const d = 파일.lstatSync(p, { bigint: true });
    if (!d.isDirectory() || d.isSymbolicLink() || !d.ino || String(d.dev) !== 표.dev ||
        String(d.ino) !== 표.ino || String(d.birthtimeNs) !== 표.birthtimeNs) return 격리기본경고('전용 폴더 교체');
    const 공간 = 파일.statfsSync(p);
    return 공간.bavail * 공간.bsize >= 12 * 1024 ** 3 ? p : 격리기본경고('여유 공간 12GiB 미만');
  } catch { return 격리기본경고('전용 폴더 확인 실패'); }
}

function 격리임시폴더(전용) {
  if (전용) {
    try { return fs.mkdtempSync(path.join(전용, 'synk-격리시험-')); } catch { 격리기본경고('전용 위치에 생성 실패'); }
  }
  return fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'synk-격리시험-'));
}

/** 빈 격리 사본을 연다 → { 사본, 원본, 닫기 }. 원본의 객체를 빌려 쓰는(--shared) 체크아웃 없는 클론이다. */
function 격리사본만들기(root, 부모찾기 = 격리전용부모) {
  const 원본 = fs.realpathSync(root);
  const env = 격리환경();
  const 폴더 = 격리임시폴더(부모찾기(원본, env));
  const 생성 = fs.lstatSync(폴더, { bigint: true });
  if (!생성.isDirectory() || fs.realpathSync.native(폴더) !== 폴더) throw Error('격리 시험 임시 폴더 경로가 달라졌다');
  const 닫기 = () => {
    try {
      const 지금 = fs.lstatSync(폴더, { bigint: true });
      if (!지금.isDirectory() || fs.realpathSync.native(폴더) !== 폴더 || 생성.dev !== 지금.dev ||
          생성.ino !== 지금.ino || (process.platform === 'win32' && 생성.birthtimeNs !== 지금.birthtimeNs)) throw Error('생성한 임시 폴더가 교체됐다');
      fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch (e) {
      if (e.code === 'ENOENT') return;
      process.stderr.write(`[일꾼] 경고: 격리 시험 사본을 치우지 못했다 (${폴더}) — ${e.code || e.message}\n`);
    }
  };
  try {
    const p = git(폴더, ['clone', '-q', '--shared', '--no-checkout', '--single-branch', '--no-tags', '--', 원본, '.'], { env, timeout: 600000 });
    if (p.status !== 0 || p.error) throw Error(`격리 사본 clone 실패 — ${(p.error?.message || String(p.stderr || '').trim()).slice(-300)}`);
    for (const args of [['config', 'core.longpaths', 'true'], ['config', 'core.hooksPath', path.join(폴더, '.git', '빈훅')], ['config', 'core.autocrlf', 'false']]) {
      const q = git(폴더, args, { env });
      if (q.status !== 0 || q.error) throw Error(`격리 사본 설정 실패 — ${String(q.stderr || '').trim().slice(-300)}`);
    }
  } catch (e) { 닫기(); throw e; }
  return { 사본: 폴더, 원본, 닫기 };
}

/** 커밋 안 파일 글(없으면 null). */
function 커밋글(폴더, 커밋, rel, env) {
  const t = git(폴더, ['-c', 'core.quotepath=false', 'ls-tree', '--format=%(objectname)', 커밋, '--', rel], { env });
  if (t.status !== 0 || t.error) throw Error(`커밋 ${String(커밋).slice(0, 10)}의 ${rel}을 찾지 못했다`);
  const 객체 = String(t.stdout).trim();
  if (!객체) return null;
  const b = git(폴더, ['cat-file', 'blob', 객체], { env });
  if (b.status !== 0 || b.error) throw Error(`커밋 ${String(커밋).slice(0, 10)}의 ${rel}을 읽지 못했다`);
  return String(b.stdout);
}

/** 격리 사본 안의 npm ci 폴더인가 → 정규화한 「/」 상대 경로(사본 자체는 '.') · 아니면 null(12-07 5차 GA2).
 *  절대 경로 · 드라이브 경로 · 「..」(역슬래시 포함)를 거르고, package.json이 있는 폴더의 실제 경로(심볼릭 링크 · 정션을 따라간 것)도 사본 안이어야 한다. */
function 사본안설치경로(폴더, p) {
  const 사본실제 = fs.realpathSync(폴더);
  if (p === '.') return '.';
  if (typeof p !== 'string' || !p || path.isAbsolute(p) || path.win32.isAbsolute(p) || /^[a-zA-Z]:/.test(p)) return null;
  const 바른 = p.replace(/\\/g, '/');
  if (바른.startsWith('/') || 바른.split('/').includes('..')) return null;
  const 안인가 = (상대) => Boolean(상대) && 상대 !== '..' && !상대.startsWith(`..${path.sep}`) && !path.isAbsolute(상대);
  const 대상 = path.resolve(사본실제, 바른);
  const 상대 = path.relative(사본실제, 대상);
  if (!안인가(상대)) return null;
  if (!fs.existsSync(path.join(대상, 'package.json'))) return null;
  let 실제;
  try { 실제 = fs.realpathSync(대상); } catch { return null; }
  if (!안인가(path.relative(사본실제, 실제))) return null;
  return 상대.split(path.sep).join('/');
}

/** conditional-qa가 고른 시험(도는것)을 도는 runner.os 집합(12-07 5차 GA3) — matrix include의 os · route 짝과 등록부(cases.json)의 route로 가른다.
 *  짝 · 등록을 못 읽거나 모르는 os · route가 있으면 null(전부 설치 — 더 까는 쪽이 안전하다). */
function 조건부OS목록(yaml, 파일읽기, 도는것) {
  try {
    const 항목 = [];
    for (const 줄 of require('./lib/희소읽기.cjs').갈래펴기(yaml).replace(/\r\n/g, '\n').split('\n')) {
      const m = 줄.match(/^\s*(-\s+)?(os|route):\s*['"]?([\w.-]+)['"]?\s*$/);
      if (!m) continue;
      if (m[1] || !항목.length) 항목.push({});
      항목[항목.length - 1][m[2]] = m[3];
    }
    const OS = (이름) => (/^windows-/.test(이름) ? 'Windows' : /^ubuntu-/.test(이름) ? 'Linux' : /^macos-/.test(이름) ? 'macOS' : null);
    const 길OS = new Map();
    for (const x of 항목) {
      if (!x.os || !x.route) continue;
      const o = OS(x.os);
      if (!o) return null;
      길OS.set(x.route, o);
    }
    if (!길OS.size) return null;
    const 고른 = new Set(도는것);
    const 길들 = new Set(JSON.parse(String(파일읽기('tools/conditional-qa/cases.json'))).cases.filter((c) => 고른.has(c.file)).map((c) => c.route));
    if (!길들.size) return null;
    const 집합 = new Set();
    for (const 길 of 길들) if (길OS.has(길)) 집합.add(길OS.get(길));
    return 집합.size ? 집합 : null;
  } catch { return null; }
}

/** 단계의 if: 식이 특정 runner.os 집합에서만 참이라고 확정할 수 있으면 그 OS 배열을, 아니면 null(보수적으로 설치 유지, 12-07 6차 GA2).
 *  예: 「runner.os == 'Windows'」 · 「runner.os == 'Windows' && steps.x.outputs.hit != 'true'」 → ['Windows'].
 *  「runner.os == 'Windows' || matrix.route == 'linux'」 · 「!(runner.os == 'Windows')」 → null(다른 OS에서도 참일 수 있다). */
function 조건OS제한(식) {
  // YAML 스칼라부터 푼다 — 줄 끝 주석(「runner.os == 'Windows' # Windows archive」) · 인용 스칼라(「"runner.os == 'Windows'"」), 12-07 7차 GA4.
  // 여러 줄 블록(if: >-)과 깨진 따옴표는 확정하지 않는다(null, 보수적으로 설치 유지).
  let 풀림;
  try { 풀림 = require('./lib/희소읽기.cjs').YAML스칼라풀기(식); } catch { return null; }
  if (/^[|>]/.test(풀림)) return null;
  const 본문 = 풀림.trim().replace(/^\$\{\{\s*([\s\S]*?)\s*\}\}$/, '$1').trim();
  if (!본문 || /!\s*\(/.test(본문)) return null;
  const 단일OS = (항) => {
    let s = 항.trim();
    while (s.startsWith('(') && s.endsWith(')')) s = s.slice(1, -1).trim();
    const m = s.match(/^runner\.os\s*==\s*['"](Windows|Linux|macOS)['"]$/);
    return m ? m[1] : null;
  };
  if (본문.includes('||')) {
    const 갈래 = 본문.split('||').map(단일OS);
    return 갈래.every(Boolean) ? [...new Set(갈래)] : null;
  }
  const 필수 = 본문.split('&&').map(단일OS).filter(Boolean);
  if (!필수.length) return null;
  const 고유 = [...new Set(필수)];
  // 서로 다른 두 OS를 &&로 묶은 모순 식은 어떤 OS에서도 거짓([])
  return 고유.length === 1 ? 고유 : [];
}

/** 워크플로 글에서 npm ci를 하는 폴더 — 주석 줄은 빼고 「(cd <경로> && … npm ci …)」 · 「npm ci … --prefix <경로>」의 <경로>.
 *  묶음(Set)을 주면(wide-tests) 「if [ "$BUNDLE" = "…" ]」 조건(한 줄 · 여러 줄 if … fi 블록)이 그 묶음에 맞을 때만 낸다. $BUNDLE 조건이 없는 줄은 늘 낸다.
 *  os집합(Set)을 주면(conditional-qa) 단계 전체의 if: 조건이 그 OS에서 거짓이라고 확정할 수 있을 때만 npm ci를 건너뛴다(12-07 6차 GA2). */
function 워크플로설치폴더(yaml, 묶음 = null, os집합 = null) {
  const 나옴 = [];
  let 현재OS = null;  // 지금 단계의 if:가 허용하는 runner.os 목록(확정 못 하면 null)
  const 조건묶음 = (줄) => { const 이름 = [...줄.matchAll(/"\$BUNDLE"\s*=\s*"([^"]+)"/g)].map((m) => m[1]); return 이름.length ? 이름 : null; };
  const 맞나 = (이름) => !묶음 || !이름 || 이름.some((x) => 묶음.has(x));
  const 쌓임 = [];  // 여러 줄 if 블록의 $BUNDLE 조건(없으면 null)
  for (const 원줄 of String(yaml).replace(/\r\n/g, '\n').split('\n')) {
    const 줄 = 원줄.trim();
    if (!줄 || 줄.startsWith('#')) continue;
    if (/^-\s+(?:name|uses|run|id|if):/.test(줄)) 현재OS = null;
    const 조건 = 줄.match(/^(?:-\s+)?if:\s*(.*)$/);
    if (조건) {
      현재OS = 조건OS제한(조건[1]);
      continue;
    }
    if (/^fi\b/.test(줄)) { 쌓임.pop(); continue; }
    if (/^if\b.*\bthen\s*$/.test(줄)) { 쌓임.push(조건묶음(줄)); continue; }
    if (!/\bnpm\s+ci\b/.test(줄)) continue;
    if (os집합 && 현재OS && !현재OS.some((o) => os집합.has(o))) continue;
    if (!쌓임.every(맞나)) continue;
    if (/^if\b/.test(줄) && !맞나(조건묶음(줄))) continue;
    for (const m of 줄.matchAll(/\(\s*cd\s+("?)([^\s"&;)]+)\1\s*&&[^)]*\bnpm\s+ci\b/g)) 나옴.push(m[2]);
    for (const m of 줄.matchAll(/\bnpm\s+ci\b[^#;&|)]*?--prefix(?:\s+|=)("?)([^\s"]+)\1/g)) 나옴.push(m[2]);
  }
  return 나옴.map((p) => p.replace(/^\.\//, '').replace(/\/+$/, '') || '.');
}

/** 격리 사본에서 npm ci할 폴더 → ['.', …정렬]. 고른 시험을 도는 CI 워크플로(커밋의 것)의 npm ci 규칙을 그대로 쓰고(wide-tests는 묶음 조건까지),
 *  시험과 그 시험이 정적으로 불러오는 파일의 위 폴더 가운데 package.json · package-lock.json이 함께 있는 곳을 더한다(워크플로가 없는
 *  저장소 · 새 꾸러미 대비, 12-07 4차 GA2). 폴더는 커밋이 꺼내진 사본(또는 작업본)이어야 한다 — 실제 package.json이 있는 곳만 남긴다. */
function 격리설치폴더(폴더, 커밋, 시험, env = 격리환경()) {
  const 고른 = 시험.map((t) => String(t).replace(/\\/g, '/'));
  const 설치 = new Set(['.']);
  const 희소 = require('./lib/희소읽기.cjs');
  const 파일읽기 = (rel) => { const 글 = 커밋글(폴더, 커밋, rel, env); if (글 === null) throw Object.assign(Error(`${rel} 없음`), { code: 'ENOENT' }); return 글; };
  for (const 이름 of 격리흐름) {
    let yaml;
    try { yaml = 파일읽기(`.github/workflows/${이름}.yml`); } catch { continue; }
    let 도는것;
    try {
      const 흐름 = 희소.흐름들.find((x) => x.이름 === 이름);
      const 도나 = 흐름.시험(폴더, yaml, 파일읽기);
      도는것 = 고른.filter((t) => 도나(t));
    } catch { continue; }
    if (!도는것.length) continue;
    let 묶음 = null;
    if (이름 === 'wide-tests') {
      const { 묶음들 } = require('./ci넓은시험.js');
      묶음 = new Set(Object.entries(묶음들).filter(([, 맞음]) => 도는것.some((t) => 맞음(t))).map(([k]) => k));
    }
    const os집합 = 이름 === 'conditional-qa' ? 조건부OS목록(yaml, 파일읽기, 도는것) : null;
    for (const p of 워크플로설치폴더(yaml, 묶음, os집합)) 설치.add(p);
  }
  // 정적 import를 따라 꾸러미 폴더를 찾는다(예: experiences/racing/… 시험이 packages/atlas/src를 불러오면 packages/atlas)
  let 찾기 = null;
  try { 찾기 = require('./관련시험.js').불러오는파일찾기(폴더); } catch { /* 시험 파일만 본다 */ }
  const 경로들 = new Set();
  for (const t of 고른) {
    경로들.add(t);
    let 이어진 = null;
    try { 이어진 = 찾기 && 찾기(t); } catch { /* 모르면 시험 파일만 */ }
    for (const p of 이어진 || []) 경로들.add(String(p).replace(/\\/g, '/'));
  }
  for (const p of 경로들) {
    if (/(^|\/)node_modules\//.test(p)) continue;
    for (let d = path.posix.dirname(p); d && d !== '.' && d !== '/'; d = path.posix.dirname(d)) {
      if (fs.existsSync(path.join(폴더, d, 'package.json')) && fs.existsSync(path.join(폴더, d, 'package-lock.json'))) 설치.add(d);
    }
  }
  if (고른.some((t) => path.posix.basename(t) === 'hermes-synk-validation-data.test.cjs')) 설치.add('영상');
  // 사본 밖(「..\」 · 절대 경로 · 링크)을 가리키는 폴더는 버린다 — npm ci가 사본 밖 node_modules를 지우지 않게(12-07 5차 GA2)
  const 남김 = [...설치].filter((p) => p !== '.').map((p) => 사본안설치경로(폴더, p)).filter((p) => p && p !== '.').sort();
  return ['.', ...new Set(남김)];
}

/** 희소 규칙 — 커밋에 tools/lib/일꾼자리희소.txt가 없으면 null(전부 꺼냄). 있으면 그 줄들 뒤에, 고른 시험을 도는 CI 워크플로(못 가르면 셋 다)의
 *  sparse-checkout에서 다시 넣는 줄(/로 시작)을 붙인다 — CI가 받는 파일은 사본에도 있어 가짜 ENOENT가 없고, CI가 뺀 파일은 읽기 기록과
 *  바깥 희소판정이 잡는다. */
function 격리희소규칙(폴더, 커밋, 시험, env) {
  const 바탕 = 커밋글(폴더, 커밋, 'tools/lib/일꾼자리희소.txt', env);
  if (바탕 === null) return null;
  const { 희소단계들 } = require('./ci읽기대조.cjs');
  const 희소 = require('./lib/희소읽기.cjs');
  const 파일읽기 = (rel) => { const 글 = 커밋글(폴더, 커밋, rel, env); if (글 === null) throw Object.assign(Error(`${rel} 없음`), { code: 'ENOENT' }); return 글; };
  const 더할 = [];
  for (const 이름 of 격리흐름) {
    let yaml;
    try { yaml = 파일읽기(`.github/workflows/${이름}.yml`); } catch { continue; }
    let 도는가 = true;
    try {
      const 흐름 = 희소.흐름들.find((x) => x.이름 === 이름);
      const 도나 = 흐름.시험(폴더, yaml, 파일읽기);
      도는가 = 시험.some((t) => 도나(String(t).replace(/\\/g, '/')));
    } catch { /* 못 가르면 넣는다(더 받는 쪽이 안전하다) */ }
    if (!도는가) continue;
    for (const 단계 of 희소단계들(yaml)) for (const 줄 of 단계.규칙) if (줄.startsWith('/')) 더할.push(줄);
  }
  // 격리설치폴더가 npm ci할 꾸러미의 package.json · package-lock.json은 바탕 규칙이 무엇이든 꺼낸다(12-07 4차 GA2)
  더할.push('/**/package.json', '/**/package-lock.json');
  return [...바탕.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim()), ...new Set(더할)].join('\n') + '\n';
}

/** 격리 사본을 커밋으로 맞추고(희소 체크아웃 · 지난 커밋 잔재 정리 · 필요한 의존성 설치) → { 추가환경 }. */
function 격리사본맞추기(사본, root, 커밋, 시험) {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(String(커밋))) throw Error('격리 시험에 확정된 커밋 해시가 필요하다');
  const 폴더 = typeof 사본 === 'string' ? 사본 : 사본.사본;
  const env = 격리환경();
  const 확인 = (p, 단계) => {
    if (p.status !== 0 || p.error) throw Error(`격리 시험 ${단계} 실패 — ${(p.error?.message || String(p.stderr || '').trim()).slice(-500)}`);
    return p.stdout;
  };
  const git실행 = (args, opts) => 확인(git(폴더, 격리Git인자(폴더, args, env), { env, timeout: 600000, ...opts }), args[0] === 'sparse-checkout' ? `sparse-checkout ${args[1]}` : args[0]);
  git실행(['update-ref', '--no-deref', 'HEAD', 커밋]);
  git실행(['update-ref', 'refs/remotes/origin/master', 커밋]);
  const 규칙 = 격리희소규칙(폴더, 커밋, 시험, env);
  if (규칙 === null) git실행(['sparse-checkout', 'disable']);
  else git실행(['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 규칙 });
  git실행(['checkout', '--detach', '--force', '-q', 커밋]);
  git실행(['clean', '-q', '-fdx', '-e', 'node_modules']);

  // 의존성 — 고른 시험을 도는 CI 워크플로의 npm ci 규칙 + 정적 import가 닿는 꾸러미(격리설치폴더), 잠금 파일이 바뀌었을 때만 npm ci(사본을 다시 쓰는 재시도는 건너뛴다)
  const 설치 = 격리설치폴더(폴더, 커밋, 시험, env);
  let 꾸러미있음 = false;
  const 사본실제 = fs.realpathSync(폴더);
  for (const 상대 of 설치) {
    // 이중 잠금 — 사본 밖에서는 npm ci를 돌리지 않는다(12-07 5차 GA2)
    const 안 = 사본안설치경로(폴더, 상대);
    if (!안) throw Error(`격리 시험 설치 폴더 ${상대}가 사본 밖이거나 꾸러미가 아니다`);
    const cwd = 안 === '.' ? 사본실제 : path.join(사본실제, 안);
    const 패키지 = path.join(cwd, 'package.json'), 잠금 = path.join(cwd, 'package-lock.json');
    if (!fs.existsSync(패키지)) continue;
    꾸러미있음 = true;
    if (!fs.existsSync(잠금)) continue;
    const 지문 = crypto.createHash('sha256').update(fs.readFileSync(잠금)).digest('hex');
    const 표 = path.join(cwd, 'node_modules', '.synk-lock');
    let 앞지문 = null;
    try { 앞지문 = fs.readFileSync(표, 'utf8').trim(); } catch { /* 처음 */ }
    if (앞지문 === 지문) continue;
    const args = ['ci', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund'];
    const npmcli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const node로 = fs.existsSync(npmcli);
    if (node로) args.unshift(npmcli);
    const npmEnv = { ...env };
    delete npmEnv.NODE_OPTIONS;
    확인(spawnSync(node로 ? process.execPath : 'npm', args, { cwd, env: npmEnv, shell: !node로 && process.platform === 'win32', windowsHide: true, encoding: 'utf8', timeout: 600000 }), `npm ci ${상대}`);
    fs.writeFileSync(표, `${지문}\n`);
  }
  if (!꾸러미있음) return { 추가환경: null };
  const 경계 = path.join(폴더, '.git', 'worker-pc-modules.cjs');
  fs.writeFileSync(경계, `'use strict';\n(${PC모듈경계.toString()})();\n`);
  return { 추가환경: { NODE_OPTIONS: '--no-global-search-paths --require=' + JSON.stringify(경계.split(path.sep).join('/')) } };
}

/** 격리 사본에서 커밋 그대로 시험을 돈다 → { 결과, 희소기록 }. 이 프로세스의 관련시험.돌리기를 직접 불러 기호 칸 · 콜백을 그대로 받는다
 *  (사본 커밋에 tools/관련시험.js가 없어도 된다). 사본(격리사본만들기 결과)을 주면 다시 쓰고 닫지 않는다 — 주지 않으면 새로 열고 닫는다. */
function 격리희소시험({ root, 커밋, 시험, 새파일 = [], 사본 = null, 한도ms = 15 * 60e3 }) {
  const 열린 = 사본 || 격리사본만들기(root);
  try {
    const { 추가환경 } = 격리사본맞추기(열린, root, 커밋, 시험);
    const 관련시험 = require('./관련시험.js');
    let 희소기록 = null;
    // 실패TAP뿌리: 깨진 파일의 TAP은 곧 지울 격리 사본이 아니라 원본 저장소의 .tmp/관련시험-실패-<시각>/에 남긴다(12-17)
    const 결과 = 관련시험.돌리기({ root: 열린.사본, 시험, 새파일, 워크트리: true, 자리: false, 한도ms, 머리: 커밋, 격리커밋: true, 추가환경,
      실패TAP뿌리: 열린.원본, 희소기록받기: (v) => { 희소기록 = v; } });
    return { 결과, 희소기록: 희소기록 || (결과 && 결과[관련시험.희소기록표]) || null };
  } finally {
    if (!사본) 열린.닫기();
  }
}

function 실패판(판들) {
  const { 시간만넘김 } = require('./관련시험.js');
  return 판들.find((판) => !판.통과함 && !시간만넘김(판)) || 판들.find((판) => !판.통과함);
}

// ── 개발 중 작업본 시험(--작업본, 축 3-B · docs/설계_PC부하분산_3축_무중단_20261209.md 3-3-2) ─────────────────────────────
// 커밋하지 않은 작업본을 merge-base(HEAD, origin/master) 위의 패치로만 서버에 보낸다. 이 PC의 .git/objects · .git/index · HEAD는 0바이트도
// 바꾸지 않는다(commit-tree · read-tree · update-index를 부르지 않고 status도 선택 잠금 없이 읽는다, A1 · GA5 · CA7). 서버는 push 관문 자리
// ~/slot/0..2와 ~/jobs를 건드리지 않고 ~/dev-test/slots/dev-0 · dev-1.lock과 ~/dev-test/jobs/<작업>만 쓰며, 끝나면 그 폴더를 바로 지운다(CA6).
// 이미 켜진 서버만 쓴다(켜기: false, GA7). 서버 꺼짐 · 자리 만석 · SSH 실패 · 용량 · 비밀 의심이면 이 PC의 node --test로 돈다(--원격전용이면 실패).
//
//   node tools/일꾼시험.js --작업본 <시험 파일…> [--원격전용]

const MiB = 1 << 20;
const 작업본파일한도 = 10 * MiB;
const 작업본합계한도 = 100 * MiB;
const 작업본막은폴더 = new Set(['.git', 'node_modules', '.tmp']);
const 작업본미디어 = /\.(?:mp4|mov|m4v|webm|mkv|avi|wav|mp3|m4a|flac|ogg|png|jpe?g|webp|gif|bmp|avif|psd|aep|prproj|blend|zip|tar|gz|7z|safetensors|pt|ckpt|onnx)$/i;
// 본문 비밀 토큰 — 이름만 적은 설명 글(이 파일 자신 포함)은 걸리지 않게 실제 토큰 꼴(충분한 길이의 몸)만 본다
const 작업본비밀토큰 = [/sk-ant-[A-Za-z0-9_-]{20,}/, /sk-proj-[A-Za-z0-9_-]{20,}/, /ghp_[A-Za-z0-9]{30,}/, /gh[pousr]_[A-Za-z0-9]{30,}/,
  /github_pat_[A-Za-z0-9_]{20,}/, /AIzaSy[0-9A-Za-z_-]{30,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];

/** 작업본 읽기용 git 환경 — 저장소를 가리키는 GIT_*를 빼고, status가 색인을 새로 쓰지 않게 선택 잠금을 끈다. */
function 작업본git환경(env = process.env) {
  const 새 = { ...env, GIT_OPTIONAL_LOCKS: '0' };
  for (const k of Object.keys(새)) if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX)$/i.test(k)) delete 새[k];
  return 새;
}

/**
 * 본문에 비밀 토큰 꼴이 있나 — 바이너리(NUL)도 건너뛰지 않는다(GA3 · GB3 · GB4).
 * ① latin1(바이트 그대로 — SQLite · 캐시 · 바이너리 안의 ASCII 키) ② UTF-8 ③ NUL이 있거나 UTF-16 BOM이면 UTF-16LE와 바이트를 맞바꾼 UTF-16BE까지 본다.
 */
function 본문비밀있나(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return false;
  const 걸림 = (글) => 작업본비밀토큰.some((re) => re.test(글));
  if (걸림(buf.toString('latin1')) || 걸림(buf.toString('utf8'))) return true;
  const bom = buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff));
  if (!bom && !buf.includes(0)) return false;
  for (const 밀기 of [0, 1]) { // 홀수 자리에서 시작하는 UTF-16 글도 놓치지 않게 한 바이트 밀어서도 본다
    const 조각 = buf.subarray(밀기, 밀기 + ((buf.length - 밀기) & ~1));
    if (!조각.length) continue;
    if (걸림(조각.toString('utf16le'))) return true;
    const 바꿈 = Buffer.from(조각);
    바꿈.swap16();
    if (걸림(바꿈.toString('utf16le'))) return true;
  }
  return false;
}

/** 10MiB를 넘어도 빼고 갈 수 있는 순수 비추적 미디어인가 — 미디어 · 아카이브 · 모델 확장자만(폴더로는 가르지 않는다, GB10). */
const 작업본미디어인가 = (p) => 작업본미디어.test(p);

/** 원격 node_modules 캐시와 어긋날 수 있는 의존성 정의 — 바뀌면 이 PC에서 돈다(GB5 · CB2). */
const 의존성정의 = new Set(['package.json', 'package-lock.json']);

/**
 * merge-base 기준 지금 작업본의 최종 차이 → { 기준, 머리, 보낼: [{ path, buf, mode }], 지울: [path], 건너뜀: [{ path, 까닭 }] } 또는 { 폴백: 사유 }.
 * 커밋 안 한 변경(status)과 push 안 한 커밋(merge-base..HEAD)을 함께 본다. 객체 · 색인 · 참조를 하나도 쓰지 않는다.
 * 부모가 링크 · 정션이거나 실제 경로가 저장소 밖인 파일은 읽지 않고 폴백한다(GB2). platform · 실제이름있음은 시험이 끼운다.
 */
function 작업본패치수집({ root, 원격기준 = 'origin/master', env = process.env, 비밀경로 = null, platform = process.platform, 실제이름있음 = null } = {}) {
  const genv = 작업본git환경(env);
  const g = (args, 옵션 = {}) => git(root, ['--no-optional-locks', '-c', 'core.quotepath=false', ...args], { env: genv, ...옵션 });
  const 머리 = g(['rev-parse', '--verify', '-q', 'HEAD^{commit}']);
  if (머리.status !== 0) return { 폴백: 'HEAD 커밋을 못 읽었다' };
  const 머리값 = String(머리.stdout).trim();
  const mb = g(['merge-base', 머리값, 원격기준]);
  const 기준 = String(mb.stdout || '').trim();
  if (mb.status !== 0 || !/^[0-9a-f]{40,64}$/.test(기준)) return { 폴백: `기준 커밋(merge-base HEAD ${원격기준})을 못 구했다` };
  const 원격본 = require('./원격오푸스워커.js');
  const 비밀 = 비밀경로 || 원격본.비밀경로;
  const 이름그대로 = 실제이름있음 || 원격본.실제이름있음;
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch (e) { return { 폴백: `저장소 실제 경로를 못 읽었다(${e.code || e.message})` }; }
  const 안인가 = (자리) => { const r = path.relative(realRoot, 자리); return r !== '' && r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

  const 표 = new Map(); // 경로 → { 추적, 상태들 }
  const 적기 = (p, 상태, 추적) => {
    const x = 표.get(p) || { 추적: false, 상태들: [] };
    x.상태들.push(상태);
    if (추적) x.추적 = true;
    표.set(p, x);
  };
  const d = 기준 === 머리값 ? { status: 0, stdout: '' }
    : g(['diff', '--name-status', '-z', '--no-renames', 기준, 머리값]);
  if (d.status !== 0) return { 폴백: `기준과 HEAD 차이를 못 읽었다 — ${String(d.stderr || '').trim().slice(0, 160)}` };
  const 칸 = String(d.stdout || '').split('\0');
  for (let i = 0; i + 1 < 칸.length; i += 2) if (칸[i]) 적기(칸[i + 1], 칸[i], true);
  const s = g(['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']);
  if (s.status !== 0) return { 폴백: `작업본 상태를 못 읽었다 — ${String(s.stderr || '').trim().slice(0, 160)}` };
  for (const 줄 of String(s.stdout || '').split('\0')) {
    if (줄.length < 4) continue;
    const xy = 줄.slice(0, 2);
    적기(줄.slice(3), xy, xy !== '??');
  }

  const 의존성 = [...표.keys()].find((p) => 의존성정의.has(p));
  if (의존성) return { 폴백: `package.json/lock 변경으로 원격 캐시와 다를 수 있다(${의존성})` };

  // Windows는 실행 비트가 없다 — 그곳에서는 색인(git ls-files -s, 새로 올린 +x 포함)을 먼저, 없으면 HEAD 트리의 모드를 따른다(읽기만, GB11)
  const 윈도 = platform === 'win32';
  let 머리모드 = null;
  if (윈도 && 표.size) {
    머리모드 = new Map();
    // 한두 경로의 실행 비트 때문에 전체 색인과 트리를 매번 펼치지 않는다.
    // Windows 명령 길이에 가까워지면 한 번에 전체를 읽고 바뀐 이름만 보관한다.
    const 이름들 = [...표.keys()];
    const 좁게 = 이름들.length <= 128 && Buffer.byteLength(JSON.stringify(이름들)) <= 6000;
    const 모드읽기 = (옵션, 목록) => {
      const r = g(['--literal-pathspecs', ...옵션, ...(좁게 ? ['--', ...목록] : [])]);
      if (r.status !== 0) return false;
      for (const e of r.stdout.split('\0')) {
        if (!e) continue;
        const k = e.indexOf('\t');
        if (k < 0) return false;
        const p = e.slice(k + 1);
        if (표.has(p) && (옵션[0] === 'ls-files' || !머리모드.has(p))) 머리모드.set(p, e.slice(0, 6));
      }
      return true;
    };
    if (!모드읽기(['ls-files', '-s', '-z'], 이름들)) return { 폴백: '색인 모드 조회 실패' };
    const 남은 = 이름들.filter(p => !머리모드.has(p));
    if (남은.length && !모드읽기(['ls-tree', '-r', '-z', 머리값], 남은)) return { 폴백: 'HEAD 모드 조회 실패' };
  }
  const 보낼 = [], 지울 = [], 건너뜀 = [];
  let 합계 = 0;
  for (const [p, x] of [...표].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (p.split('/').some((seg) => 작업본막은폴더.has(seg.toLowerCase()))) { 건너뜀.push({ path: p, 까닭: '막은 폴더(.git · node_modules · .tmp)' }); continue; }
    if (비밀(p)) return { 폴백: `비밀 의심 파일 포함: ${p}` };
    const 지운추적 = x.상태들.some((xy) => xy[0] === 'D' || xy[1] === 'D');
    // 부모 폴더가 링크 · 정션이면 그 너머(저장소 밖일 수 있다)를 읽지 않는다 — 부모가 파일로 바뀐 것은 아래 lstat(ENOTDIR)이 지움으로 본다
    const 부모 = 원격본.부모걸림(root, p);
    if (부모 && 부모 !== '부모 경로가 폴더가 아니다') return { 폴백: `링크 또는 저장소 밖 경로 포함(${p} · ${부모})` };
    const 곳 = path.join(root, ...p.split('/'));
    let st;
    try { st = fs.lstatSync(곳); } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') { 지울.push(p); continue; }
      return { 폴백: `작업본 파일을 못 읽었다: ${p} (${e.code || e.message})` };
    }
    // 지운 추적 파일 자리에 폴더가 생겼으면(entry → entry/child.js) 옛 파일을 지운다 — 폴더 안 새 파일은 따로 보낸다(GB8 · CB3)
    if (지운추적 && st.isDirectory()) { 지울.push(p); continue; }
    // 대소문자만 바꾼 이름(Old.js → old.js)은 대소문자를 가리지 않는 Windows에서 lstat이 새 이름을 집는다 — 정확한 이름이 없으면 지운다(GB9)
    if (윈도 && 지운추적 && !이름그대로(root, p)) { 지울.push(p); continue; }
    if (st.isSymbolicLink()) {
      const buf = Buffer.from(fs.readlinkSync(곳).replace(/\\/g, '/'), 'utf8');
      보낼.push({ path: p, buf, mode: '120000' });
      합계 += buf.length;
    } else if (st.isFile()) {
      if (st.size > 작업본파일한도) {
        const 순수비추적 = !x.추적 && x.상태들.every((v) => v === '??');
        if (순수비추적 && 작업본미디어인가(p)) { 건너뜀.push({ path: p, 까닭: '10MiB 넘는 비추적 미디어' }); continue; }
        return { 폴백: `10MiB 넘는 ${x.추적 ? '추적 수정' : '비추적'} 파일: ${p}` };
      }
      let buf;
      let fd = null;
      try {
        // 열린 핸들 기준으로 부모 링크 · 저장소 내부 · dev/ino 일치를 재검증해 열기 직전 교체(TOCTOU)를 차단한다(r2 GA15).
        fd = fs.openSync(곳, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        const 부모후 = 원격본.부모걸림(root, p);
        if (부모후) return { 폴백: `링크 또는 저장소 밖 경로 포함(${p} · ${부모후})` };
        const 실제 = fs.realpathSync(곳);
        if (!안인가(실제)) return { 폴백: `링크 또는 저장소 밖 경로 포함(${p})` };
        const fst = fs.fstatSync(fd);
        const lst = fs.lstatSync(곳);
        if (!fst.isFile() || !lst.isFile() || (fst.ino && lst.ino && (fst.ino !== lst.ino || fst.dev !== lst.dev))) {
          return { 폴백: `링크 또는 저장소 밖 경로 포함(${p} · 열기 중 파일이 바뀌었다)` };
        }
        buf = fs.readFileSync(fd);
      } catch (e) {
        return { 폴백: e.code === 'ELOOP' ? `링크 또는 저장소 밖 경로 포함(${p})` : `작업본 파일을 못 읽었다: ${p} (${e.code || e.message})` };
      } finally { if (fd !== null) try { fs.closeSync(fd); } catch { /* 무시 */ } }
      if (본문비밀있나(buf)) return { 폴백: `비밀 의심 파일 포함: ${p}(본문 토큰)` };
      const 실행 = 머리모드 ? 머리모드.get(p) === '100755' : (st.mode & 0o111) !== 0;
      보낼.push({ path: p, buf, mode: 실행 ? '100755' : '100644' });
      합계 += buf.length;
    } else {
      건너뜀.push({ path: p, 까닭: '보통 파일이 아니다(폴더 · 하위 저장소)' });
      continue;
    }
    if (합계 > 작업본합계한도) return { 폴백: `보낼 합계가 100MiB를 넘는다(${Math.round(합계 / MiB)}MiB)` };
  }
  // 다른 세션이 수집 중 HEAD를 옮겼다면 두 커밋의 자료를 섞지 않는다.
  const 확인 = g(['rev-parse', '--verify', '-q', 'HEAD^{commit}']);
  if (확인.status !== 0 || String(확인.stdout).trim() !== 머리값) return { 폴백: '작업본 수집 중 HEAD 변경' };
  return { 기준, 머리: 머리값, 보낼, 지울, 건너뜀, 합계 };
}

/** 패치 묶음 — gzip([머리 길이 4바이트][머리 JSON][보낼 파일 바이트를 차례로]). */
function 패치묶기(수집, 시험) {
  const 머리 = Buffer.from(JSON.stringify({ v: 1, 기준: 수집.기준, 시험,
    보낼: 수집.보낼.map((f) => ({ p: f.path, m: f.mode, n: f.buf.length })), 지울: 수집.지울 }), 'utf8');
  const 길이 = Buffer.alloc(4);
  길이.writeUInt32BE(머리.length);
  return zlib.gzipSync(Buffer.concat([길이, 머리, ...수집.보낼.map((f) => f.buf)]), { level: 6 });
}

/** 희소 규칙(tools/lib/일꾼자리희소.txt, 비원뿔 무늬) → 경로가 꺼낼 것인가. 파일과 그 위 폴더 가운데 마지막으로 맞는 줄이 이긴다. 서버에서도 돈다. */
function 희소무늬맞나(규칙글) {
  const 무늬들 = String(규칙글).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((줄) => {
    let p = 줄, 뺌 = false;
    if (p.startsWith('!')) { 뺌 = true; p = p.slice(1); }
    const 폴더만 = p.endsWith('/');
    if (폴더만) p = p.replace(/\/+$/, '');
    const 고정 = p.startsWith('/') || p.includes('/');
    p = p.replace(/^\/+/, '');
    let re = '';
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === '*' && p[i + 1] === '*') {
        if (p[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else if (c === '*') re += '[^/]*';
      else if (c === '?') re += '[^/]';
      else if (c === '[') {
        const 끝 = p.indexOf(']', i + 1);
        if (끝 < 0) { re += '\\['; continue; }
        let 안 = p.slice(i + 1, 끝).replace(/\\/g, '\\\\');
        if (안.startsWith('!')) 안 = '^' + 안.slice(1);
        re += `[${안}]`;
        i = 끝;
      } else re += c.replace(/[.+^${}()|\\]/g, '\\$&');
    }
    return { 뺌, 폴더만, re: new RegExp(고정 ? `^${re}$` : `(?:^|/)${re}$`) };
  });
  // 폴더 전체 경로에 적용된 가장 뒤의 규칙까지는 형제들이 공유한다.
  // 그보다 뒤에서 파일 자체에 맞는 규칙이 있으면 매번 그 규칙이 이긴다.
  const 부모표 = new Map();
  return (경로) => {
    const p = String(경로);
    const 끝 = p.lastIndexOf('/');
    const 부모 = p.slice(0, 끝 + 1);
    let 번호 = 부모표.get(부모);
    if (번호 === undefined) {
      번호 = -1;
      for (let i = p.indexOf('/'); i >= 0; i = p.indexOf('/', i+1)) {
        const 위 = p.slice(0,i);
        for (let j = 무늬들.length-1; j > 번호; j--) {
          if (무늬들[j].re.test(위)) { 번호 = j; break; }
        }
      }
      부모표.set(부모, 번호);
    }
    for (let j = 무늬들.length-1; j > 번호; j--) {
      const m = 무늬들[j];
      if (!m.폴더만 && m.re.test(p)) return !m.뺌;
    }
    return 번호 >= 0 && !무늬들[번호].뺌;
  };
}

/** 서버에서 도는 꺼내기 · 적용기(node -e). list <repo> <기준> <목록파일>: 그 커밋의 희소 규칙으로 꺼낼 파일 목록(NUL).
 *  서버 저장소는 파일 내용을 쓸 때 받는 꼴이라, 서버가 꺼낸 적 없는 커밋(문지기가 합친 뒤 내 가지에 남은 커밋)이 기준이면 내용이 빠져 있다. 시험용 사본은 스스로 못 받으니 list가 빠진 것만 한 번에 받아 둔다.
 *  apply <묶음.gz> <작업폴더> <시험목록>: 패치를 덮고 지우고, 있는 시험 파일만 시험 목록(NUL)에 쓴다. 이상하면 던진다(→ 비0 → 이 PC에서 돈다). */
function 작업본적용기() {
  const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), { execFileSync } = require('node:child_process');
  const [, , 할일, ...인자] = process.argv;
  const 안전 = (p) => typeof p === 'string' && p.length > 0 && !p.startsWith('/') && !/[\\\0]/.test(p)
    && p.split('/').every((s) => s && s !== '.' && s !== '..' && s.toLowerCase() !== '.git');
  if (할일 === 'list') {
    const [repo, base, out] = 인자;
    let 규칙 = null;
    try { 규칙 = execFileSync('git', ['-C', repo, 'show', `${base}:tools/lib/일꾼자리희소.txt`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 24 }); } catch { /* 규칙 없음 — 다 꺼낸다 */ }
    const 맞나 = 규칙 === null ? () => true : 희소무늬맞나(규칙);
    const 목록 = execFileSync('git', ['-C', repo, 'ls-tree', '-r', '-z', '--full-tree', base], { maxBuffer: 1 << 30 }).toString('utf8').split('\0');
    const 고른 = [], 번호들 = new Set();
    for (const e of 목록) {
      const k = e.indexOf('\t');
      if (k < 0) continue;
      const [, 종류, 번호] = e.slice(0, k).split(' ');
      const p = e.slice(k + 1);
      if (종류 === 'blob' && 맞나(p)) { 고른.push(p); 번호들.add(번호); }
    }
    const 빠짐 = execFileSync('git', ['-C', repo, 'cat-file', '--batch-check'], { input: [...번호들].join('\n'), env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }, maxBuffer: 1 << 28 }).toString().split('\n').filter((l) => l.endsWith(' missing')).map((l) => l.split(' ')[0]);
    if (빠짐.length) execFileSync('git', ['-C', repo, '-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', 'origin', '--no-tags', '--no-write-fetch-head', '--filter=blob:none', '--stdin'], { input: `${빠짐.join('\n')}\n` });
    fs.writeFileSync(out, 고른.length ? 고른.join('\0') + '\0' : '');
    return;
  }
  if (할일 !== 'apply') throw Error(`모르는 할일: ${할일}`);
  const [묶음, W, 시험목록] = 인자;
  const b = zlib.gunzipSync(fs.readFileSync(묶음), { maxOutputLength: 2 ** 31 - 1 });
  const n = b.readUInt32BE(0);
  const 머리 = JSON.parse(b.subarray(4, 4 + n).toString('utf8'));
  let at = 4 + n;
  const 부모확인 = (p) => {
    let d = W;
    for (const s of p.split('/').slice(0, -1)) {
      d = path.join(d, s);
      let st;
      try { st = fs.lstatSync(d); } catch { return; }
      if (st.isSymbolicLink() || !st.isDirectory()) throw Error(`부모가 폴더가 아니다: ${p}`);
    }
  };
  for (const p of 머리.지울 || []) {
    if (!안전(p)) throw Error(`안전하지 않은 경로: ${JSON.stringify(p)}`);
    부모확인(p);
    fs.rmSync(path.join(W, p), { recursive: true, force: true });
  }
  for (const f of 머리.보낼 || []) {
    if (!안전(f.p) || !Number.isSafeInteger(f.n) || f.n < 0) throw Error(`안전하지 않은 항목: ${JSON.stringify(f.p)}`);
    const buf = b.subarray(at, at + f.n);
    at += f.n;
    if (buf.length !== f.n) throw Error('묶음이 짧다');
    부모확인(f.p);
    const 곳 = path.join(W, f.p);
    fs.mkdirSync(path.dirname(곳), { recursive: true });
    fs.rmSync(곳, { recursive: true, force: true });
    if (f.m === '120000') fs.symlinkSync(buf.toString('utf8'), 곳);
    else { fs.writeFileSync(곳, buf); fs.chmodSync(곳, f.m === '100755' ? 0o755 : 0o644); }
  }
  if (at !== b.length) throw Error('묶음 끝이 맞지 않다');
  const 시험 = 머리.시험 || [];
  for (const t of 시험) {
    if (!안전(t) || t.startsWith('-')) throw Error(`시험 경로가 이상하다: ${JSON.stringify(t)}`);
    if (!fs.statSync(path.join(W, t)).isFile()) throw Error(`시험 파일이 없다: ${t}`);
  }
  fs.writeFileSync(시험목록, 시험.join('\0'));
}

/** 서버에서 돌 적용기 프로그램 글(node -e로 푼다) — 희소무늬맞나를 함께 싣는다. */
const 작업본적용글 = () => `const 희소무늬맞나 = ${희소무늬맞나.toString()};\n(${작업본적용기.toString()})();\n`;

/** 작업본 시험 원격 명령(ssh 인자, stdin은 패치 묶음). 종료: 시험 결과(0 · 1 …) · 124 시간 넘김 · 201~205 준비 실패(→ 이 PC에서 돈다).
 *  Windows ssh가 원격 명령을 약 8KB에서 자르므로 적용기는 압축해 base64로 싣는다(시험이 8,000바이트 아래로 묶는다). */
function 작업본원격명령({ 작업, 기준, 한도초 = 900, 동등 = false }) {
  const 적용 = zlib.deflateSync(Buffer.from(작업본적용글(), 'utf8'), { level: 9 }).toString('base64');
  const 부트 = 'eval(require("zlib").inflateSync(Buffer.from(process.argv[1],"base64")).toString())';
  return `set -o pipefail
${원격러스트}
JOB=${홑따옴(작업)}; BASE=${홑따옴(기준)}; A=${홑따옴(적용)}; BOOT=${홑따옴(부트)}
say() { printf '[일꾼 작업본] %s\\n' "$*" >&2; }
mkdir -p ~/dev-test/slots ~/dev-test/jobs || exit 201
find ~/dev-test/jobs -mindepth 1 -maxdepth 1 -mmin +180 -exec rm -rf {} + 2>/dev/null
JOBDIR=~/dev-test/jobs/$JOB
trap 'rm -rf "$JOBDIR"' EXIT
mkdir -p "$JOBDIR/w" && cat > "$JOBDIR/patch.gz" || { say "패치를 못 받았다"; exit 201; }
got=
for i in $(seq 0 15); do
  for n in 0 1; do
    exec 9>>~/dev-test/slots/dev-$n.lock || exit 202
    if flock -n 9; then got=$n; break 2; fi
    exec 9>&-
  done
  [ "$i" -lt 15 ] && sleep 1
done
[ -n "$got" ] || { say "개발 자리 둘이 15초 동안 다 찼다"; exit 202; }
git -C ~/repo cat-file -e "$BASE^{commit}" 2>/dev/null || { say "서버 미러에 기준 커밋이 아직 없다"; exit 203; }
# 자리마다 별도 HEAD와 인덱스를 둔다. git ls-files를 쓰는 시험은 희소 밖의 추적 경로도 알아야 한다.
git clone -q --shared --no-tags --no-checkout ~/repo "$JOBDIR/w" &&
  git -C "$JOBDIR/w" reset -q --mixed --no-refresh "$BASE" || { say "시험용 Git 인덱스 준비 실패"; exit 204; }
node -e "$BOOT" "$A" list ~/repo "$BASE" "$JOBDIR/files.list" || { say "꺼낼 목록 실패"; exit 204; }
git -C "$JOBDIR/w" -c checkout.workers=6 checkout-index --stdin -z < "$JOBDIR/files.list" || { say "기준 커밋 꺼내기 실패"; exit 204; }
node -e "$BOOT" "$A" apply "$JOBDIR/patch.gz" "$JOBDIR/w" "$JOBDIR/tests.list" || { say "패치 적용 실패"; exit 205; }
LOCKSHA=$(git -C ~/repo rev-parse --verify -q "$BASE:package-lock.json" 2>/dev/null || echo none)
NODEVER=$(node -v 2>/dev/null || echo unknown)
LOCKKEY="\${LOCKSHA}|\${NODEVER}"
NMSLOT=~/dev-test/nm-dev-$got
NM=
if [ -d "$NMSLOT/node_modules" ] && [ "$(cat "$NMSLOT/.synk-lock" 2>/dev/null)" = "$LOCKKEY" ]; then
  NM="$NMSLOT/node_modules"
else
  CACHE_BASE="\${SYNK_NODE_CACHE:-/opt/synk-worker/claude-node-cache}"
  [ "$(basename "$CACHE_BASE")" = node_modules ] && CACHE_BASE="$(dirname "$CACHE_BASE")"
  CAND=
  if [ ! -L "$CACHE_BASE/node_modules" ] && [ -d "$CACHE_BASE/node_modules" ]; then
    if [ "$LOCKSHA" != none ]; then
      if [ -f "$CACHE_BASE/.lock.sha" ] && [ "$(cat "$CACHE_BASE/.lock.sha" 2>/dev/null)" = "$LOCKSHA" ]; then CAND="$CACHE_BASE/node_modules"; fi
    else
      CAND="$CACHE_BASE/node_modules"
    fi
  fi
  rm -rf "$NMSLOT.tmp" && mkdir -p "$NMSLOT.tmp"
  if [ -n "$CAND" ]; then
    mkdir -p "$NMSLOT.tmp/node_modules" && cp -a "$CAND/." "$NMSLOT.tmp/node_modules" || { rm -rf "$NMSLOT.tmp"; say "개발 캐시 복사 실패"; exit 204; }
  elif [ "$LOCKSHA" != none ] && [ "\${SYNK_NODE_CI_FALLBACK:-1}" != 0 ] && [ -f "$JOBDIR/w/package.json" ] && [ -f "$JOBDIR/w/package-lock.json" ]; then
    cp "$JOBDIR/w/package.json" "$JOBDIR/w/package-lock.json" "$NMSLOT.tmp/" && (cd "$NMSLOT.tmp" && npm ci --ignore-scripts --no-audit --no-fund --prefer-offline >/dev/null 2>&1) || { rm -rf "$NMSLOT.tmp"; say "기준 커밋 node_modules 설치 실패"; exit 204; }
  else
    rm -rf "$NMSLOT.tmp"; say "기준 커밋과 맞는 node_modules 캐시가 없다"; exit 204
  fi
  printf '%s' "$LOCKKEY" > "$NMSLOT.tmp/.synk-lock" && rm -rf "$NMSLOT" && mv "$NMSLOT.tmp" "$NMSLOT" || { rm -rf "$NMSLOT.tmp"; say "개발 캐시 교체 실패"; exit 204; }
  NM="$NMSLOT/node_modules"
fi
[ -n "$NM" ] || { say "node_modules 캐시가 없다"; exit 204; }
[ -e "$JOBDIR/w/node_modules" ] || ln -s "$NM" "$JOBDIR/w/node_modules"
mapfile -d '' -t T < "$JOBDIR/tests.list"
cd "$JOBDIR/w" || exit 205
say "dev-$got 자리 · 기준 \${BASE:0:10} 위 작업본으로 시험 \${#T[@]}개"
umask go-w || exit 205
CI=1 timeout ${Math.max(30, Math.floor(한도초))} node --test --test-reporter=${동등 ? './tools/lib/시험동등기록.cjs' : 'tap'} "\${T[@]}"`;
}

// CLI와 검수 묶음에서만 자동 위임한다. 올리기용 파일별 판정과 읽기 기록은 관련시험의 기존 경로를 따른다.
function 개발자동시험(root, 시험, { env = process.env, platform = process.platform, 돌림 = spawnSync,
  환경찾기 = require('./관련시험.js').환경시험, 수집 = 작업본패치수집, 저장소, 공개만 = false } = {}) {
  if (platform !== 'win32' || env.NODE_TEST_CONTEXT || env.SYNK_일꾼 === '끔' ||
    require('./lib/ego차례.js').가드꺼짐(env) || 시험.length < 8 || path.resolve(root) !== path.resolve(__dirname, '..')) return null;
  if (require('./lib/일꾼PC우선.cjs').PC우선(env)) return null;
  const 기존 = p => /^tests\/[^:*?"<>|\\]+\.test\.[cm]?js$/.test(p);
  const 기존가능 = !공개만 && 시험.every(기존);
  // 별도 실행기나 수집기를 받은 호출에서 직접 SSH를 열어 그 계약을 우회하지 않는다.
  const 공개가능 = 돌림===spawnSync && 수집===작업본패치수집 &&
    !env.NODE_OPTIONS && !env.NODE_PATH && !env.SYNK_READ_TRACE_DIR && env.SYNK_PUBLIC_TESTS!=='off';
  if (!기존가능 && !공개가능) return null;
  if (!시험.every(p => (기존(p) || /^(?:experiences|desktop|tools|packages|atlas|strata)\/[\p{L}\p{N}._\/-]+\.test\.[cm]?js$/u.test(p)) &&
      !p.split('/').some(part=>!part || part.startsWith('.') || part==='node_modules') &&
      fs.statSync(path.join(root,p),{throwIfNoEntry:false})?.isFile())) return null;
  // 우선 기존 공개 파일만으로 완결되는 시험을 찾는다. 변경 중인 다른 작업의 대형 파일은 수집하지 않는다.
  const 검증 = require('./lib/일꾼동등검증.cjs');
  const 공통 = { env, platform, 돌림, 환경찾기, 수집, 저장소, 실행기: __filename };
  let 선택 = false;
  if (공개가능 && new Set(시험).size === 시험.length) {
    const r = 검증.위임(root, 시험, { ...공통, 공개계획(폴더, 후보) {
      const plan = require('./lib/공개모듈시험.cjs').계획(폴더, 후보);
      선택 = !!plan && plan.tests.length >= 8;
      return 선택 ? plan : null;
    }});
    // 원격에서 실제로 시작한 시험의 실패나 불일치를 다른 경로로 덮지 않는다.
    if (r || 선택) return r;
  }
  if (!기존가능 || (시험.length < 24 &&
      시험.reduce((n, p) => n + fs.statSync(path.join(root, p)).size, 0) < 512 * 1024)) return null;
  return 검증.위임(root, 시험, 공통);
}

// 검수 묶음과 명령줄 모두 PC에서 node --test를 실행하는 구간에만 자리를 잡는다.
function 개발시험자리(조건, 실행) {
  return require('./관련시험.js').개발시험자리(조건, 실행);
}

/** 이 PC에서 node --test로 돈다 → 종료 코드. */
function 작업본로컬돌림({ root, 시험, env = process.env }) {
  const 새 = { ...env };
  delete 새.NODE_TEST_CONTEXT;
  const p = 개발시험자리({ root, 시험, env }, () =>
    spawnSync(process.execPath, ['--test', ...require('./lib/관련시험몰이.cjs').로컬인자(env), ...시험], { cwd: root, env: 새, stdio: 'inherit', windowsHide: true }));
  return p.status ?? 1;
}

/**
 * --작업본 한 판 → 종료 코드. 원격에서 시험이 돌면 그 결과, 못 돌면 이 PC의 node --test 결과(원격전용이면 2).
 * 덧: { 서버({ 주소얻기, ssh인자 }), 돌림(ssh spawnSync 자리), 로컬돌림, 수집, 까닭확인, 알림 } — 시험이 끼운다.
 */
async function 작업본실행({ root, 시험, 원격전용 = false, 동등 = false, env = process.env, 한도초 = 900 }, 덧 = {}) {
  const 알림 = 덧.알림 || ((m) => console.error(m));
  const 로컬 = 덧.로컬돌림 || 작업본로컬돌림;
  const 상대시험 = [];
  for (const t of 시험) {
    const r = path.relative(root, path.resolve(root, t));
    if (!r || r.startsWith('..') || path.isAbsolute(r)) { 알림(`[일꾼시험 --작업본] 저장소 밖 시험 파일: ${t}`); return 2; }
    상대시험.push(r.split(path.sep).join('/'));
  }
  const 폴백 = (사유) => {
    if (원격전용) { 알림(`[일꾼시험 --작업본] 원격을 못 씀 — ${사유} · --원격전용이라 이 PC에서 돌지 않는다`); return 2; }
    알림(`[일꾼시험 --작업본] 원격을 못 씀 — ${사유} · 이 PC에서 node --test로 돈다`);
    return 로컬({ root, 시험: 상대시험, env });
  };
  if (require('./lib/ego차례.js').가드꺼짐(env)) return 폴백('SYNK_LOAD_GUARD=off');
  const 까닭 = (덧.까닭확인 || 못쓰는까닭)(root);
  if (까닭) return 폴백(까닭);
  let 수집;
  try { 수집 = (덧.수집 || 작업본패치수집)({ root, env }); } catch (e) { return 폴백(`작업본 차이를 못 모았다 — ${e.message}`); }
  if (수집.폴백) {
    // 전체 패치의 용량 한도는 유지한다. 원격전용과 대조용 호출은 처음 정한 계약대로 처리한다.
    if (!원격전용 && !동등 && !덧.돌림 && !덧.수집 && !덧.로컬돌림 && /^(?:10MiB 넘는 |보낼 합계가 100MiB)/.test(수집.폴백)) {
      const r=개발자동시험(root,상대시험,{env,공개만:true});
      if (r) { process.stdout.write(r.stdout); return r.status; }
    }
    return 폴백(수집.폴백);
  }
  if (동등) {
    const stamp = require('./lib/일꾼동등검증.cjs').입력지문(수집);
    if (!stamp) return 폴백('입력을 빠짐없이 비교할 수 없다');
    알림('SYNK_INPUT1 ' + stamp);
  }
  const 서버 = 덧.서버 || require('./일꾼서버.js');
  let 주소;
  try { 주소 = await 서버.주소얻기({ 켜기: false, 최대기다림초: 10 }); } catch (e) { return 폴백(`서버 확인 실패 — ${e.message}`); }
  if (!주소) return 폴백('일꾼 서버가 꺼져 있다(켜지 않는다)');
  const 작업 = `${Date.now()}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  const 묶음 = 패치묶기(수집, 상대시험);
  알림(`[일꾼시험 --작업본] 기준 ${수집.기준.slice(0, 10)} · 보냄 ${수집.보낼.length} · 지움 ${수집.지울.length}${수집.건너뜀.length ? ` · 건너뜀 ${수집.건너뜀.length}` : ''} · ${Math.ceil(묶음.length / 1024)}KB`);
  const p = (덧.돌림 || spawnSync)('ssh', [...서버.ssh인자(주소), 작업본원격명령({ 작업, 기준: 수집.기준, 한도초, 동등 })],
    { input: 묶음, stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true, timeout: (한도초 + 300) * 1000 });
  if (p.error || p.status === null) return 폴백(`SSH가 끝까지 가지 않았다(${p.error?.code || p.signal || '모름'})`);
  if (p.status === 255 || p.status >= 200) return 폴백(`서버 준비 실패(${p.status})`);
  if (p.status === 124) 알림(`[일꾼시험 --작업본] 서버에서 ${한도초}초 안에 끝나지 않았다`);
  return p.status;
}

async function main(argv = process.argv.slice(2)) {
  const root = path.resolve(__dirname, '..');
  if (argv[0]==='--자동') {
    const 시험=argv.slice(1).map(f=>f.replace(/\\/g,'/').replace(/^\.\//,''));
    if (!시험.length || !시험.every(f=>/^[\p{L}\p{N}_][\p{L}\p{N}._\/-]*\.test\.[cm]?js$/u.test(f) &&
        !f.split('/').some(x=>!x || x.startsWith('.') || x==='node_modules') &&
        fs.statSync(path.join(root,f),{throwIfNoEntry:false})?.isFile())) {
      console.error('사용법 node tools/일꾼시험.js --자동 <저장소 안 시험 파일…>');
      return 2;
    }
    const r=개발자동시험(root,시험,{공개만:true});
    if (r) { process.stdout.write(r.stdout); return r.status; }
    console.error('[일꾼시험] PC에서 전체 %d파일 실행',시험.length);
    return 작업본로컬돌림({root,시험});
  }
  if (argv.includes('--작업본')) {
    const 시험 = argv.filter((a) => !a.startsWith('--'));
    if (!시험.length) { console.error('사용: node tools/일꾼시험.js --작업본 <시험 파일…> [--원격전용]'); return 2; }
    return 작업본실행({ root, 시험, 원격전용: argv.includes('--원격전용'), 동등: argv.includes('--동등기록') });
  }
  const i = argv.indexOf('--커밋');
  const rev = i >= 0 ? argv[i + 1] : 'HEAD';
  const 시험 = argv.filter((a, k) => !a.startsWith('--') && !(i >= 0 && k === i + 1));
  if (!시험.length) { console.error('사용: node tools/일꾼시험.js <시험 파일…> [--커밋 <rev>]'); return 2; }
  git(root, ['fetch', '-q', 'origin', 'master']);
  const 머리 = git(root, ['rev-parse', rev]).stdout.trim();
  const 바탕 = git(root, ['merge-base', 머리, 'origin/master']).stdout.trim();
  const 일꾼 = await 준비({ root, 머리, 바탕 });
  if (일꾼.못씀) { console.log(`일꾼을 못 씀 — ${일꾼.못씀}`); return 1; }
  // 서버에서 실패한 시험은 그 결과를 보인다. PC 전용 파일은 같은 커밋의 임시 사본에서만 확인한다.
  const 관련시험 = require('./관련시험.js');
  const r = 관련시험.일꾼으로({ root, 시험, 새파일: [], 한도ms: 15 * 60e3, 일꾼 });
  if (r.되돌림) { console.log(`일꾼에서 시험이 돌지 않았다 — ${r.되돌림}`); return 1; }
  let pc = null, 차이 = null;
  if (r.이PC전용?.length) {
    try { pc = PC커밋시험(root, 머리, r.이PC전용); } catch (e) { 차이 = e.message; }
  }
  const 판들 = pc ? [r, pc] : [r];
  const 깨진판 = 실패판(판들);
  const 결과글 = !깨진판 ? (차이 ? '확인 실패' : '통과') : 관련시험.시간만넘김(깨진판) ? '시간 넘김' : '깨짐';
  const pc글 = pc ? ` · 서버에서 건너뛴 ${r.이PC전용.length}파일은 이 PC의 지정 커밋에서 ${pc.통과}/${pc.시험} (건너뜀 ${pc.건너뜀 ?? '?'}, ${pc.초}초)` : '';
  console.log(`${결과글} — ${pc ? '일꾼 ' : ''}${r.통과}/${r.시험} · 건너뜀 ${r.건너뜀 ?? '?'} · 일꾼 ${r.초}초 · 준비 ${일꾼.준비초}초${pc글}${깨진판?.이유 ? ` · ${깨진판.이유}` : ''}`);
  if (차이) console.error(`확인 실패 — ${차이}`);
  for (const 판 of 판들) {
    for (const x of 판.실패) console.log(`  ✗ ${x.이름}${x.위치 ? ` (${x.위치})` : ''}`);
  }
  return 깨진판 || 차이 ? 1 : 0;
}

module.exports = { 개발자동시험, 개발시험자리, 준비, 실행, 응답읽기, 올리기명령, 올리기응답, 꾸러미올리기, 판마다꾸러미, 못쓰는까닭, 우리저장소인가, PC사본빌리기, PC커밋시험, 실패판, 격리사본만들기, 격리사본맞추기, 격리희소시험, 격리희소규칙, 격리설치폴더, 사본안설치경로,
  격리Git인자, 격리전용부모, 작업본패치수집, 작업본실행, 작업본원격명령, 작업본적용글, 작업본로컬돌림, 패치묶기, 희소무늬맞나, 본문비밀있나 };

if (require.main === module) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
