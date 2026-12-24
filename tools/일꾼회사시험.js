#!/usr/bin/env node
/**
 * 일꾼 회사 시험 — 회사 서버 5,414개 Linux Node 24 제품 시험을 일꾼 서버(synk-worker-1) Docker에서 고속 실행한다.
 *
 * 왜: 2코어 예비 서버(synk-company-2)에서 18~22분 걸리던 제품 시험을, 일꾼 서버의 격리된
 *     node:24-bookworm-slim 컨테이너(--network=none · --read-only · --cpus=16 · --test-concurrency=16)에서
 *     2~3분 만에 끝내고, 기존 .tmp/company-release-light/py/test-job.py 와 동일한 스키마(synk-company-light-tests/v1)를 돌려준다.
 *
 * 사용법:
 *   node tools/일꾼회사시험.js --저장소 [--동시 16] [--시험 <파일...>] [--결과 <JSON 경로>]
 *   node tools/일꾼회사시험.js --후보 <candidate 폴더> --부모 <parent 폴더> --시험목록 <JSON 파일> [--동시 16] [--결과 <JSON 경로>]
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const 일꾼서버 = require('./일꾼서버.js');

const 기본이미지 = 'node:24-bookworm-slim';
const 우선이미지 = 'synk-company-qa:node24';
const 기본동시 = 16;
const 최대동시 = 일꾼서버.코어수; // docker run --cpus는 서버 코어 수보다 큰 값을 거절한다
const 원격시험뿌리 = '/home/runner/company-qa-jobs';
const 안전경로꼴 = /^(?!\/)(?!-)(?!.*\.\.)[A-Za-z0-9가-힣._/@ -]+$/;

function 셸따옴(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

function 시험경로검증(rel) {
  const s = String(rel || '').replace(/\\/g, '/').trim();
  if (!s || !안전경로꼴.test(s) || s.includes('\0')) {
    throw new Error(`허용되지 않는 시험 파일 경로다: ${rel}`);
  }
  return s;
}

/** TAP 출력에서 node:test 요약 숫자와 실패 파일 목록을 추출한다 */
function TAP파싱(tapText) {
  const txt = String(tapText || '');
  const counts = {};
  for (const k of ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']) {
    const m = new RegExp(`^# ${k} (\\d+)\\r?$`, 'm').exec(txt);
    if (m) counts[k] = Number(m[1]);
  }
  const failingFiles = [];
  const re = /^not ok \d+ - (.+?)\r?$/gm;
  let m;
  while ((m = re.exec(txt)) !== null && failingFiles.length < 80) {
    failingFiles.push(m[1]);
  }
  return { counts, failingFiles };
}

/** synk-company-light-tests/v1 계약과 동일한 격리 Docker 실행 명령 배열 생성 */
function 도커명령짓기({ 이미지 = 기본이미지, 후보경로, 부모경로, 동시 = 기본동시, 메모리, 시험당제한초 = 120, 컨테이너명, 시험목록 }) {
  if (!Array.isArray(시험목록) || !시험목록.length) throw new Error('시험 목록이 비었다');
  const 검증목록 = 시험목록.map(시험경로검증);
  const cpusNum = Math.min(최대동시, Math.max(1, Number(동시) || 기본동시));
  const cpus = String(cpusNum);
  const mem = 메모리 || (cpusNum >= 8 ? '16g' : '8g');
  const pidsLimit = Math.max(1024, cpusNum * 256);
  const args = [
    'docker', 'run', '--rm',
    ...(컨테이너명 ? ['--name', 컨테이너명] : []),
    '--network=none',
    `--cpus=${cpus}`,
    `--memory=${mem}`,
    `--memory-swap=${mem}`,
    `--pids-limit=${pidsLimit}`,
    '--read-only',
    '--tmpfs', '/tmp:rw,nosuid,nodev,exec,size=4g',
    '--mount', `type=bind,src=${후보경로},dst=/candidate,readonly`,
  ];
  if (부모경로) {
    args.push('--mount', `type=bind,src=${부모경로},dst=/parent,readonly`);
  }
  const testArgs = ['node', '--test', '--test-reporter=tap', `--test-concurrency=${cpus}`];
  if (Number.isFinite(시험당제한초) && 시험당제한초 > 0) {
    testArgs.push(`--test-timeout=${Math.round(시험당제한초 * 1000)}`);
  }
  testArgs.push('--');
  args.push(
    '-w', '/candidate',
    '-e', 'NODE_ENV=test',
    '-e', 'SYNK_TEST_REAL_BACKUP_LOCK_TIMEOUT=1',
    '-e', 'CANDIDATE_ROOT=/candidate',
    ...(부모경로 ? ['-e', 'PARENT_ROOT=/parent'] : []),
    '-e', 'SYNK_COMPANY_HOST=127.0.0.1',
    이미지,
    'env',
    '-u', 'MESSENGER_DATA_DIR',
    '-u', 'SYNK_COMPANY_DATA',
    '-u', 'SYNK_COMPANY_BACKGROUND_JOBS_ENABLED',
    '-u', 'SYNK_COMPANY_WORK_NOTIFICATIONS_ENABLED',
    ...testArgs,
    ...검증목록
  );
  return args;
}

function 인자파싱(argv) {
  const 옵션 = {
    저장소: false,
    후보: null,
    부모: null,
    시험목록파일: null,
    시험들: [],
    동시: 기본동시,
    이미지: null,
    타임아웃초: 900,
    시험당제한초: 120,
    결과: null,
    유지: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`);
      return argv[++i];
    };
    if (a === '--저장소') 옵션.저장소 = true;
    else if (a === '--유지') 옵션.유지 = true;
    else if (a === '--후보') 옵션.후보 = path.resolve(값());
    else if (a === '--부모') 옵션.부모 = path.resolve(값());
    else if (a === '--시험목록') 옵션.시험목록파일 = path.resolve(값());
    else if (a === '--시험') 옵션.시험들.push(값());
    else if (a === '--이미지') 옵션.이미지 = 값();
    else if (a === '--결과') 옵션.결과 = path.resolve(값());
    else if (a === '--동시') {
      const n = Number(값());
      if (!Number.isInteger(n) || n < 1 || n > 최대동시) throw new Error(`--동시 값은 1~${최대동시} 정수여야 한다`);
      옵션.동시 = n;
    } else if (a === '--타임아웃초') {
      const s = Number(값());
      if (!Number.isFinite(s) || s < 30 || s > 3600) throw new Error('--타임아웃초는 30~3600 사이여야 한다');
      옵션.타임아웃초 = Math.round(s);
    } else if (a === '--시험당제한초') {
      const s = Number(값());
      if (!Number.isFinite(s) || s < 10 || s > 600) throw new Error('--시험당제한초는 10~600 사이여야 한다');
      옵션.시험당제한초 = Math.round(s);
    } else {
      throw new Error(`알 수 없는 인자: ${a}`);
    }
  }
  if (!옵션.저장소 && !옵션.후보) throw new Error('--저장소 또는 --후보 <폴더>를 지정해 주세요');
  return 옵션;
}

/** 저장소 기본 회사 서버 테스트 목록을 수집한다 */
function 기본회사시험찾기(repoRoot) {
  const dirs = [
    'docs/마케팅/온라인마케팅지도/engagement/company',
    'tools/company-messenger/tests',
  ];
  const out = [];
  for (const d of dirs) {
    const abs = path.join(repoRoot, d);
    if (!fs.existsSync(abs)) continue;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (ent.isFile() && /\.test\.[cm]?js$/i.test(ent.name)) {
        out.push(`${d}/${ent.name}`);
      }
    }
  }
  return out.sort();
}

const 기본전송제외 = [
  '--exclude=.git',
  '--exclude=node_modules',
  '--exclude=.tmp',
  '--exclude=.env',
  '--exclude=.env.*',
  '--exclude=*.sqlite',
  '--exclude=*.sqlite3',
  '--exclude=*.sqlite-*',
  '--exclude=*.db',
  '--exclude=*.key',
  '--exclude=*.pem',
  '--exclude=./data',
  '--exclude=qa-output',
];

const 위험파일꼴 = /(?:^|\/)(?:\.env(?:\..+)?|[^/]+\.(?:sqlite3?|sqlite-[^/]+|db|key|pem|p12|pfx))$/i;

/**
 * 후보 디렉터리에서 운영 데이터·미추적 파일을 제외한 허용 파일 목록을 판별한다.
 * 1) release-manifest.json이 있으면 매니페스트의 봉인 파일 목록만 허용(verifiedNoProdData=true)
 * 2) git 작업본이면 git ls-files 추적 파일만 허용(미추적 운영 덤프·백업 원천 차단, verifiedNoProdData=true)
 * 3) 둘 다 아닌 임의 디렉터리면 verifiedNoProdData=false(결과 JSON의 productionData=null로 정직 보고)
 */
function 후보화이트리스트판별(로컬폴더, 제한접두사들 = null) {
  const manifestPath = path.join(로컬폴더, 'release-manifest.json');
  if (fs.existsSync(manifestPath)) {
    const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (Array.isArray(m.files) && m.files.length > 0) {
      const rels = ['release-manifest.json'];
      for (const row of m.files) {
        if (!row || typeof row.path !== 'string') continue;
        const p = 시험경로검증(row.path);
        if (위험파일꼴.test(p)) continue;
        rels.push(p);
      }
      return { mode: 'manifest', verifiedNoProdData: true, files: [...new Set(rels)] };
    }
  }
  const gitCheck = spawnSync('git', ['-C', 로컬폴더, 'rev-parse', '--is-inside-work-tree'], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  });
  if (gitCheck.status === 0 && (gitCheck.stdout || '').trim() === 'true') {
    const lsArgs = ['-C', 로컬폴더, 'ls-files', '-z', ...(제한접두사들?.length ? ['--', ...제한접두사들] : [])];
    const ls = spawnSync('git', lsArgs, {
      maxBuffer: 64 << 20,
      timeout: 30000,
      windowsHide: true,
    });
    if (ls.status === 0 && ls.stdout && ls.stdout.length > 0) {
      const files = ls.stdout.toString('utf8').split('\0').filter(Boolean).filter((rel) => {
        if (위험파일꼴.test(rel)) return false;
        return fs.existsSync(path.join(로컬폴더, rel));
      });
      if (files.length > 0) {
        return { mode: 'git-tracked', verifiedNoProdData: true, files };
      }
    }
  }
  return { mode: 'directory-unverified', verifiedNoProdData: false, files: null };
}

/** 화이트리스트 파일만 하드링크(폴백 복사)로 임시 스테이징해 Windows 한글 경로·심볼릭링크 탈출·오류 정리를 모두 보장한다 */
function 화이트리스트스테이징(로컬폴더, 파일목록) {
  const realRoot = fs.realpathSync(로컬폴더);
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cqa-stage-'));
  try {
    for (const rel of 파일목록) {
      const src = path.join(로컬폴더, rel);
      if (!fs.existsSync(src)) continue;
      const st = fs.lstatSync(src);
      if (!st.isFile()) continue;
      // 중간 디렉터리 심볼릭 링크를 통한 후보 폴더 바깥 파일 유출을 차단한다.
      const realSrc = fs.realpathSync(src);
      const relFromRoot = path.relative(realRoot, realSrc);
      if (!relFromRoot || relFromRoot.startsWith('..') || path.isAbsolute(relFromRoot)) {
        throw new Error(`후보 폴더 바깥으로 연결된 파일은 전송하지 않는다: ${rel}`);
      }
      const dst = path.join(stage, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      try {
        fs.linkSync(realSrc, dst);
      } catch {
        fs.copyFileSync(realSrc, dst);
      }
    }
    return stage;
  } catch (err) {
    try { fs.rmSync(stage, { recursive: true, force: true }); } catch { /* ignore */ }
    throw err;
  }
}

function 디렉터리전송(주소, 로컬폴더, 원격대상, { 제한접두사들 = null, 제외옵션 = 기본전송제외 } = {}) {
  const wl = 후보화이트리스트판별(로컬폴더, 제한접두사들);
  let tarRoot = 로컬폴더;
  let tempStage = null;
  try {
    if (wl.files) {
      tempStage = 화이트리스트스테이징(로컬폴더, wl.files);
      tarRoot = tempStage;
    }
    const tarTargets = !wl.files && 제한접두사들?.length ? 제한접두사들 : ['.'];
    const tarArgs = wl.files
      ? ['-cf', '-', '-C', tarRoot, '.']
      : ['-cf', '-', ...제외옵션, '-C', tarRoot, ...tarTargets];
    const tar = spawnSync('tar', tarArgs, {
      maxBuffer: 1024 * 1024 * 1024,
      timeout: 300000,
      windowsHide: true,
    });
    if (tar.status !== 0) throw new Error(`tar 실패: ${String(tar.stderr || '').slice(0, 300)}`);
    const up = spawnSync('ssh', [...일꾼서버.ssh인자(주소), `mkdir -p ${셸따옴(원격대상)} && tar -xf - -m -C ${셸따옴(원격대상)}`], {
      input: tar.stdout,
      encoding: 'utf8',
      timeout: 600000,
      maxBuffer: 16 << 20,
      windowsHide: true,
    });
    if (up.status !== 0) throw new Error(`원격 전송 실패: ${(up.stderr || up.stdout || '').slice(0, 300)}`);
    return wl;
  } finally {
    if (tempStage) {
      try { fs.rmSync(tempStage, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}

async function 실행(argv) {
  const 옵션 = 인자파싱(argv);
  const repoRoot = path.resolve(__dirname, '..');
  let 후보폴더 = 옵션.후보;
  let 시험목록 = [...옵션.시험들];

  if (옵션.저장소) {
    후보폴더 = repoRoot;
    if (!시험목록.length) 시험목록 = 기본회사시험찾기(repoRoot);
  }
  if (옵션.시험목록파일) {
    const parsed = JSON.parse(fs.readFileSync(옵션.시험목록파일, 'utf8'));
    const list = Array.isArray(parsed) ? parsed : (parsed.tests || []);
    시험목록.push(...list);
  }
  if (!시험목록.length) throw new Error('실행할 시험 파일이 없다');
  시험목록 = [...new Set(시험목록.map(시험경로검증))];

  const 주소 = await 일꾼서버.주소얻기({ 켜기: true });
  if (!주소) throw new Error('일꾼 서버를 켜지 못했다');

  const 작업ID = `cqa-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const 컨테이너명 = `synk-${작업ID}`;
  const 원격작업 = `${원격시험뿌리}/${작업ID}`;
  const 원격후보 = `${원격작업}/candidate`;
  const 원격부모 = 옵션.부모 ? `${원격작업}/parent` : null;
  const t0 = Date.now();

  try {
    console.error(`[일꾼회사시험] ${시험목록.length}개 시험 파일 준비 → ${일꾼서버.서버이름} (동시=${옵션.동시})`);
    let 전송정보;
    let 부모전송정보 = null;
    if (옵션.저장소) {
      const 필요한경로 = [
        'docs/마케팅/온라인마케팅지도/engagement/company',
        'tools/company-messenger',
        'tools/lib',
        'tools/company-release',
        'package.json',
      ].filter((p) => fs.existsSync(path.join(repoRoot, p)));
      전송정보 = 디렉터리전송(주소, repoRoot, 원격후보, { 제한접두사들: 필요한경로 });
    } else {
      전송정보 = 디렉터리전송(주소, 후보폴더, 원격후보);
      if (옵션.부모) 부모전송정보 = 디렉터리전송(주소, 옵션.부모, 원격부모);
    }
    const 운영데이터차단증명 = Boolean(
      전송정보?.verifiedNoProdData && (!옵션.부모 || 부모전송정보?.verifiedNoProdData)
    );

    let 선택이미지 = 옵션.이미지;
    if (!선택이미지) {
      const probe = spawnSync('ssh', [...일꾼서버.ssh인자(주소), `docker image inspect ${셸따옴(우선이미지)} >/dev/null 2>&1 && echo YES || echo NO`], {
        encoding: 'utf8',
        timeout: 15000,
        windowsHide: true,
      });
      선택이미지 = (probe.stdout || '').trim() === 'YES' ? 우선이미지 : 기본이미지;
    }

    const dockerArgs = 도커명령짓기({
      이미지: 선택이미지,
      후보경로: 원격후보,
      부모경로: 원격부모,
      동시: 옵션.동시,
      시험당제한초: 옵션.시험당제한초,
      컨테이너명,
      시험목록,
    });
    const cmdStr = dockerArgs.map(셸따옴).join(' ');
    const existChecks = 시험목록.map((f) => `test -f ${셸따옴(`${원격후보}/${f}`)} || { echo ${셸따옴(`MISSING_TEST_FILE: ${f}`)} >&2; exit 66; }`);
    const remoteScript = [
      'set -o pipefail',
      `trap 'docker rm -f ${셸따옴(컨테이너명)} >/dev/null 2>&1 || true' EXIT INT TERM`,
      `find ${원격시험뿌리} -mindepth 1 -maxdepth 1 -type d ! -name ${셸따옴(작업ID)} -mmin +240 -exec rm -rf {} + 2>/dev/null || true`,
      ...existChecks,
      `NODE_VER=$(docker run --rm --network=none ${셸따옴(선택이미지)} node --version </dev/null)`,
      'echo "@@NODE_VER $NODE_VER"',
      `timeout --signal=TERM --kill-after=15 ${옵션.타임아웃초} ${cmdStr} </dev/null`,
    ].join('\n') + '\n';

    const r = spawnSync('ssh', [...일꾼서버.ssh인자(주소), 'bash -s'], {
      input: remoteScript,
      encoding: 'utf8',
      timeout: (옵션.타임아웃초 + 60) * 1000,
      maxBuffer: 128 << 20,
      windowsHide: true,
    });
    const rawOut = `${r.stdout || ''}\n${r.stderr || ''}`;
    const verMatch = /^@@NODE_VER (v[\d.]+)/m.exec(r.stdout || '');
    const { counts, failingFiles } = TAP파싱(r.stdout || '');
    const passed = r.status === 0 && (counts.tests || 0) > 0 && (counts.fail || 0) === 0 && (counts.cancelled || 0) === 0 && (counts.pass || 0) > 0;
    const 결과객체 = {
      schema: 'synk-company-light-tests/v1',
      status: passed ? 'passed' : 'failed',
      exit: r.status ?? 1,
      counts,
      failingFiles,
      image: 선택이미지,
      nodeVersion: verMatch ? verMatch[1] : null,
      cpus: String(옵션.동시),
      concurrency: 옵션.동시,
      files: 시험목록.length,
      tapSha256: crypto.createHash('sha256').update(rawOut).digest('hex'),
      seconds: Math.round((Date.now() - t0) / 100) / 10,
      network: 'none',
      productionData: 운영데이터차단증명 ? false : null,
      sourceIsolation: 전송정보?.mode || 'unknown',
      worker: 일꾼서버.서버이름,
      ...(passed ? {} : { errorDetail: (r.stderr || '').trim().slice(-400) || null }),
      at: new Date().toISOString(),
    };
    if (옵션.결과) {
      fs.mkdirSync(path.dirname(옵션.결과), { recursive: true });
      fs.writeFileSync(옵션.결과, JSON.stringify(결과객체, null, 2) + '\n');
    }
    console.log(JSON.stringify(결과객체, null, 2));
    return passed ? 0 : 1;
  } finally {
    const cleanupCmd = 옵션.유지
      ? `docker rm -f ${셸따옴(컨테이너명)} >/dev/null 2>&1 || true`
      : `docker rm -f ${셸따옴(컨테이너명)} >/dev/null 2>&1 || true; rm -rf ${셸따옴(원격작업)}`;
    spawnSync('ssh', [...일꾼서버.ssh인자(주소), cleanupCmd], { timeout: 30000, windowsHide: true });
  }
}

module.exports = { 셸따옴, 시험경로검증, TAP파싱, 도커명령짓기, 인자파싱, 기본회사시험찾기, 기본이미지, 우선이미지, 기본전송제외, 후보화이트리스트판별 };

if (require.main === module) {
  실행(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((e) => {
    console.error(`\n🔴 [일꾼회사시험] ${e.message}\n`);
    process.exitCode = 1;
  });
}
