#!/usr/bin/env node
'use strict';
/* 윈도우 무대 시험 — 원격 오푸스 워커와 일꾼 서버의 무대 시험을 GitHub 윈도우 러너에서 나눠 돈다(12-17).
 *
 * 왜 있나: 이 시험들은 서버로 보낼 bash 명령을 임시 HOME에서 그대로 돌린다(tests/lib/원격오푸스워커_무대.js). 윈도우에서는
 *   Git Bash, perl로 흉내 낸 flock, detached 끔 같은 다른 갈래를 지나는데 일꾼 서버(리눅스)는 그 갈래를 못 본다. 그래서
 *   tools/일꾼서버.js 같은 중심 모듈을 바꾼 push마다 이 PC가 열네 파일의 윈도우 몫을 돌았고, 바쁜 PC에서는 관련 시험 단계가
 *   15분 한도를 넘겼다(12-16 실측 1,516초). 이제 .github/workflows/windows-stage.yml이 이 파일들을 돌고, tools/관련시험.js의
 *   이PC몫은 그 워크플로가 실제로 뜨는 push에서만 이 파일들을 이 PC 몫에서 뺀다(tools/lib/윈도우CI덮음.cjs).
 *   그래도 남던 시험 가운데 윈도우 러너에서 건너뜀 없이 도는 것은 목록에 덧으로 얹어 함께 돈다(12-17 실측 2,463초의 이 PC 몫 27파일).
 *   tools/lib/윈도우CI덮음.cjs가 이 파일의 지문을 확인한다 — 이 파일을 바꾸면 그쪽 지문도 함께 바꾼다(그전까지는 덮지 않는다).
 *
 * 쓰기: node tools/윈도우무대시험.js [--나눔 <번호>/<수>] [--동시 <수>] [--폴더 <dir>] [--목록]
 *   --나눔 1/4  무게로 고르게 나눈 네 몫 가운데 둘째(0부터). 매트릭스의 strategy.job-index/job-total을 그대로 준다.
 *   --목록      이 몫의 파일만 찍고 끝낸다.
 * 통과: 파일마다 종료 0, # fail 0, # cancelled 0, 시험 1개 이상, 건너뛴 시험은 목록의 「허용건너뜀」 까닭(이 PC에서도 윈도우라서 건너뛰는 것)과
 *   바쁜 판에서 시간 목표만 판정하지 못한 것뿐이다. bash가 없다, 링크를 못 만든다, Go 바이너리가 없다 같은 환경 탓 건너뜀은 실패로 본다 —
 *   윈도우 갈래를 본 척하지 않게.
 * 실패한 파일은 TAP 전체와 「✗ 새 실패: 파일 — 시험」 줄을 찍는다(tools/ci빨간불.js가 --log-failed에서 읽는다). 시험 이름을 못 뽑은 파일은
 *   이름 자리에 그 경로를 넣는다 — ci빨간불은 이름으로 묶어서, 같은 까닭(한도에 끊김 따위)으로 깨진 두 파일이 한 실패로 합쳐지지 않게(12-17 설계 검토).
 * 시간: 파일 하나는 15분, 한 몫 전체는 22분 안에 끝낸다. 넘기면 돌던 파일을 끊고 아직 못 돈 파일까지 실패로 적는다. 끊은 파일이 끊기 뒤에도
 *   끝나지 않으면 기다리지 않고 실패로 적고, 다 끝나면 남은 손잡이가 있어도 스스로 나간다. 이 도구가 도는 단계의 시간 한도(25분)에 닿으면
 *   그 단계는 실패로 끝나지만, 작업의 시간 한도에 닿으면 GitHub가 run을 취소로 끝내고 tools/ci빨간불.js는 취소된 run을 세지 않는다 —
 *   그래서 워크플로는 단계마다 한도를 두고 작업 한도를 그 합보다 길게 둔다(12-17 설계 검토 · 검수, tests/윈도우무대시험.test.js가 대조한다).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { tap실패 } = require('./lib/tap실패.js');

const ROOT = path.resolve(__dirname, '..');
const 목록파일 = 'tools/윈도우무대시험.json';
// 파일마다 node를 띄우고 무대를 차리는 몫 — 서버에서 0초로 잰 파일도 몫을 나눌 때 그만큼은 센다
const 띄움무게 = 5;
// 러너가 바빠 시간 목표만 판정하지 못한 건너뜀(tests/_부하판정.cjs skipIfLoaded) — 그 시험의 나머지 확인은 다 돈 뒤이고, 이 PC도 바쁘면 똑같이
// 건너뛴다. 잰 값이 글에 들어 있어 까닭 목록으로는 못 적는다
const 부하건너뜀 = / not judged in a loaded run: loaded, /;
// 파일 하나와 한 몫 전체의 시간 한도 — 전체 한도는 작업의 timeout-minutes보다 준비 몫만큼 짧아야 한다(tests/윈도우무대시험.test.js가 대조한다)
const 파일한도ms = 15 * 60e3;
const 전체한도ms = 22 * 60e3;
// 끊은 뒤 끝나기를 기다리는 시간 — 넘기면 끝나지 않은 채로 실패로 적고 넘어간다(taskkill이 걸리거나 프로세스가 안 죽어도 몫이 멈추지 않게)
const 끊음유예ms = 15e3;

/** 목록(JSON 글) → { 파일: [{ 경로, 무게, 덧? }], 허용건너뜀: [까닭], 띄움: [경로 패턴] }. 꼴이 틀리면 던진다.
 *  덧: 무대 시험은 아니지만 중심 모듈 push에서 이 PC 몫에 남던 시험 가운데 윈도우 러너에서 건너뜀 없이 도는 것(12-17). */
function 목록풀기(글) {
  const j = JSON.parse(글);
  if (!j || !Array.isArray(j.파일) || !j.파일.length) throw new Error(`${목록파일}에 파일 목록이 없다`);
  const 파일 = j.파일.map((x) => {
    if (!x || typeof x.경로 !== 'string' || !/^tests\/[^\s\\]+\.test\.[cm]?js$/.test(x.경로)) throw new Error(`${목록파일}의 경로가 틀렸다: ${JSON.stringify(x)}`);
    const 무게 = Number(x.무게);
    if (!Number.isFinite(무게) || 무게 < 0) throw new Error(`${목록파일}의 ${x.경로} 무게가 틀렸다`);
    if (x.덧 !== undefined && x.덧 !== true) throw new Error(`${목록파일}의 ${x.경로} 덧이 true가 아니다`);
    return { 경로: x.경로, 무게, ...(x.덧 ? { 덧: true } : {}) };
  });
  const 경로들 = 파일.map((x) => x.경로);
  if (new Set(경로들).size !== 경로들.length) throw new Error(`${목록파일}에 같은 파일이 두 번 있다`);
  const 글목록 = (v, 이름) => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.some((s) => typeof s !== 'string' || !s.trim())) throw new Error(`${목록파일}의 ${이름}이 글 목록이 아니다`);
    return [...v];
  };
  return { 파일, 허용건너뜀: 글목록(j.허용건너뜀, '허용건너뜀'), 띄움: 글목록(j.띄움, '띄움') };
}
const 목록읽기 = (root = ROOT) => 목록풀기(fs.readFileSync(path.join(root, 목록파일), 'utf8'));

/** 무게가 큰 것부터 가장 가벼운 몫에 넣는다(같으면 앞 몫) — 매트릭스의 몫들이 같은 목록에서 같은 답을 내고, 파일은 꼭 한 몫에만 든다. */
function 나누기(파일, 수) {
  if (!Number.isInteger(수) || 수 < 1) throw new Error(`나눌 수가 틀렸다: ${수}`);
  const 몫 = Array.from({ length: 수 }, () => ({ 파일: [], 무게: 0 }));
  const 차례 = [...파일].sort((a, b) => b.무게 - a.무게 || (a.경로 < b.경로 ? -1 : a.경로 > b.경로 ? 1 : 0));
  for (const f of 차례) {
    let k = 0;
    for (let i = 1; i < 수; i++) if (몫[i].무게 < 몫[k].무게) k = i;
    몫[k].파일.push(f.경로);
    몫[k].무게 += f.무게 + 띄움무게;
  }
  return 몫;
}

/** 시험 파일 하나의 TAP과 종료 코드 → { 통과함, 셈, 건너뜀: [{ 이름, 까닭 }], 못된건너뜀, 실패: [{ 이름, 위치 }], 까닭: [글] }. */
function tap판정(글, { 종료 = 0, 허용건너뜀 = [] } = {}) {
  const 줄들 = String(글 || '').replace(/\r/g, '').split('\n');
  // 요약은 TAP 맨 끝의 한 덩이다 — 마지막 「# tests」 줄부터 끝까지에서만 칸마다 꼭 한 줄을 읽는다. 시험이 찍은 글이 앞에 같은 꼴로 섞여도,
  // 맨 끝 요약이 잘렸을 때 앞의 줄을 빌려 오지 않는다(12-17 검수)
  const 머리 = 줄들.findLastIndex((l) => /^# tests \d+$/.test(l));
  const 요약 = 머리 < 0 ? [] : 줄들.slice(머리);
  const 수 = (k) => {
    const 줄 = 요약.filter((l) => new RegExp(`^# ${k} \\d+$`).test(l));
    return 줄.length === 1 ? Number(줄[0].split(' ')[2]) : null;
  };
  const 셈 = { 시험: 수('tests'), 통과: 수('pass'), 실패수: 수('fail'), 취소: 수('cancelled'), 건너뜀: 수('skipped'), 할일: 수('todo') };
  const 건너뜀 = [];
  for (const 줄 of 줄들) {
    const m = /^\s*ok \d+ - (.*?) # SKIP(?: (.*))?$/.exec(줄);
    if (m) 건너뜀.push({ 이름: m[1], 까닭: (m[2] || '').trim() });
  }
  const 허용 = new Set(허용건너뜀);
  const 못된건너뜀 = 건너뜀.filter((x) => !허용.has(x.까닭) && !부하건너뜀.test(x.까닭));
  const 실패 = tap실패(글).실패.map((x) => ({ 이름: x.시험, 위치: x.위치 }));
  const 까닭 = [];
  if (종료 !== 0) 까닭.push(종료 === null ? '시간 넘김으로 끊음' : `종료 ${종료}`);
  // 요약 여섯 줄이 다 있고 pass · fail · cancelled · skipped · todo의 합이 tests와 같아야 한다 — 잘리거나 섞인 TAP을 통과로 보지 않는다(12-17 검수)
  const 칸들 = [셈.통과, 셈.실패수, 셈.취소, 셈.건너뜀, 셈.할일];
  if (셈.시험 === null || 칸들.some((x) => x === null)) 까닭.push('TAP 요약이 없거나 모자란다');
  else if (셈.시험 === 0) 까닭.push('시험이 0개다');
  else if (칸들.reduce((a, b) => a + b, 0) !== 셈.시험) 까닭.push(`TAP 요약이 맞지 않는다(tests ${셈.시험} ≠ ${칸들.join(' + ')})`);
  if (셈.실패수) 까닭.push(`실패 ${셈.실패수}`);
  if (셈.취소) 까닭.push(`취소 ${셈.취소}`);
  // 요약의 건너뜀이 찾은 SKIP 줄보다 많으면 까닭을 못 본 건너뜀이 있다(tools/lib/서버못본시험.cjs 건너뛴시험과 같은 잣대)
  if (셈.건너뜀 !== null && 셈.건너뜀 > 건너뜀.length) 까닭.push(`요약의 건너뜀 ${셈.건너뜀}이 찾은 건너뜀 ${건너뜀.length}보다 많다`);
  if (못된건너뜀.length) 까닭.push(`허용하지 않은 건너뜀 ${못된건너뜀.length}(${못된건너뜀.slice(0, 3).map((x) => x.까닭 || '까닭 없음').join(' · ')})`);
  return { 통과함: 까닭.length === 0, 셈, 건너뜀, 못된건너뜀, 실패, 까닭 };
}

/** 자식과 그 자식들까지 끊는다 — node --test가 띄운 시험 프로세스 · bash가 남지 않게 나무째 끊는다.
 *  윈도우는 taskkill /T, 그 밖은 자식을 새 프로세스 묶음으로 띄웠으니 묶음째 끊는다. */
function 나무끊기(자식) {
  if (!자식 || 자식.exitCode !== null) return;
  if (process.platform === 'win32') {
    const r = spawnSync('taskkill', ['/pid', String(자식.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 30e3 });
    if (r.error || r.status !== 0) try { 자식.kill('SIGKILL'); } catch { /* 이미 끝났다 */ }
    return;
  }
  try { process.kill(-자식.pid, 'SIGKILL'); } catch { try { 자식.kill('SIGKILL'); } catch { /* 이미 끝났다 */ } }
}

/** 파일 하나를 node --test로 돌려 TAP · 표준 오류를 폴더에 받는다 → { 경로, 종료, 초, tap, 오류글 }.
 *  파일한도ms가 지나면 끊고(끊기), 끊음유예ms 안에 끝나지 않으면 끝나기를 기다리지 않고 종료 null로 푼다. */
function 한파일({ root, 경로, 번호, 폴더, 시험한도ms, 파일한도ms, 끊기 = 나무끊기, 유예ms = 끊음유예ms }) {
  return new Promise((풀림) => {
    const tap = path.join(폴더, `${번호}.tap`), 오류 = path.join(폴더, `${번호}.err`);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // node --test 안에서 불러도 자식이 부모 실행기로 결과를 보내지 않게
    const 시작 = Date.now(), 오류fd = fs.openSync(오류, 'w');
    const 자식 = spawn(process.execPath, ['--test', `--test-timeout=${시험한도ms}`, '--test-reporter=tap', `--test-reporter-destination=${tap}`, 경로],
      { cwd: root, env, windowsHide: true, stdio: ['ignore', 'ignore', 오류fd], detached: process.platform !== 'win32' });
    let 끊음 = false, 끝남 = false, 유예 = null;
    const 끝 = (종료, 덧글 = '') => {
      if (끝남) return;
      끝남 = true;
      clearTimeout(시계);
      clearTimeout(유예);
      try { fs.closeSync(오류fd); } catch { /* 이미 닫혔다 */ }
      const 읽기 = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
      풀림({ 경로, 종료: 끊음 ? null : 종료, 초: Math.round((Date.now() - 시작) / 1000), tap: 읽기(tap), 오류글: `${읽기(오류)}${덧글}` });
    };
    const 시계 = setTimeout(() => {
      끊음 = true;
      try { 끊기(자식); } catch { /* 끊기가 실패해도 아래 유예가 푼다 */ }
      유예 = setTimeout(() => 끝(null, `\n파일 한도에 끊었지만 ${Math.round(유예ms / 1000)}초 안에 끝나지 않았다\n`), 유예ms);
    }, 파일한도ms);
    자식.on('error', () => 끝(-1));
    자식.on('exit', (code) => 끝(code === null ? -1 : code));
  });
}

/** 파일들을 동시에 몇씩 돌린다 → [{ 경로, 종료, 초, tap, 오류글 }](목록 차례). 하나가 끝날 때마다 알림(결과)을 부른다.
 *  전체한도ms가 지나면 돌던 파일은 끊고(종료 null) 아직 못 돈 파일은 돌리지 않고 종료 null로 적는다 — 둘 다 실패로 판정된다. */
async function 돌리기({ root = ROOT, 파일들, 동시 = 2, 폴더, 시험한도ms = 120000, 파일한도ms: 한파일한도ms = 파일한도ms, 전체한도ms: 한도 = 전체한도ms,
  알림 = () => {}, 시계 = Date.now, 끊기 = 나무끊기, 유예ms = 끊음유예ms }) {
  const 결과 = new Array(파일들.length);
  const 마감 = 시계() + 한도;
  let 다음 = 0;
  const 일꾼 = async () => {
    while (다음 < 파일들.length) {
      const 번호 = 다음++;
      const 남은 = 마감 - 시계();
      결과[번호] = 남은 <= 0
        ? { 경로: 파일들[번호], 종료: null, 초: 0, tap: '', 오류글: `한 몫 전체 한도(${Math.round(한도 / 60e3)}분) 안에 차례가 오지 않아 돌지 못했다` }
        : await 한파일({ root, 경로: 파일들[번호], 번호, 폴더, 시험한도ms, 파일한도ms: Math.min(한파일한도ms, 남은), 끊기, 유예ms });
      알림(결과[번호]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(동시, 파일들.length)) }, 일꾼));
  return 결과;
}

function 인자읽기(argv) {
  const 옵션 = { 나눔: [0, 1], 동시: 2, 폴더: null, 목록만: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], 값 = () => { if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--나눔') {
      const m = /^(\d+)\/(\d+)$/.exec(값());
      if (!m || Number(m[2]) < 1 || Number(m[1]) >= Number(m[2])) throw new Error('--나눔은 <번호>/<수> 꼴이고 번호는 0부터 수보다 작다');
      옵션.나눔 = [Number(m[1]), Number(m[2])];
    } else if (a === '--동시') {
      옵션.동시 = Number(값());
      if (!Number.isInteger(옵션.동시) || 옵션.동시 < 1) throw new Error('--동시는 1 이상의 정수다');
    } else if (a === '--폴더') 옵션.폴더 = path.resolve(값());
    else if (a === '--목록') 옵션.목록만 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return 옵션;
}

/** 이 몫의 TAP을 받을 새 폴더 — 몫마다 따로 만들어, 여러 몫이 같은 --폴더를 줘도 번호가 같은 TAP을 서로 덮지 않는다(12-17 검수). */
function 몫폴더(위, 번호, 수) {
  if (위) fs.mkdirSync(위, { recursive: true });
  return fs.mkdtempSync(path.join(위 || os.tmpdir(), 위 ? `몫${번호}-${수}-` : 'synk-윈도우무대-'));
}

async function main(argv = process.argv.slice(2)) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  const 목록 = 목록읽기();
  const [번호, 수] = 옵션.나눔;
  const 몫 = 나누기(목록.파일, 수)[번호];
  console.log(`윈도우 무대 시험 ${번호 + 1}/${수}몫 — ${몫.파일.length}파일(무게 ${몫.무게}): ${몫.파일.join(', ')}`);
  if (옵션.목록만 || !몫.파일.length) return 0;
  const 폴더 = 몫폴더(옵션.폴더, 번호, 수);
  const 판정들 = new Map();
  const 결과 = await 돌리기({ 파일들: 몫.파일, 동시: 옵션.동시, 폴더, 알림: (r) => {
    const 판 = tap판정(r.tap, { 종료: r.종료, 허용건너뜀: 목록.허용건너뜀 });
    판정들.set(r.경로, 판);
    const 건너뜀 = 판.건너뜀.length ? ` · 건너뜀 ${판.건너뜀.length}(${[...new Set(판.건너뜀.map((x) => x.까닭))].join(' · ')})` : '';
    console.log(`${판.통과함 ? '✓' : '✗'} ${r.경로} — 통과 ${판.셈.통과 ?? '?'}/${판.셈.시험 ?? '?'}${건너뜀} · ${r.초}초${판.통과함 ? '' : ` · ${판.까닭.join(' · ')}`}`);
  } });
  const 깨진 = 결과.filter((r) => !판정들.get(r.경로).통과함);
  for (const r of 깨진) {
    const 판 = 판정들.get(r.경로);
    console.log(`\n──── ${r.경로} TAP ────\n${r.tap.trimEnd()}`);
    if (r.오류글.trim()) console.log(`──── ${r.경로} 표준 오류(끝 40줄) ────\n${r.오류글.trimEnd().split('\n').slice(-40).join('\n')}`);
    const 이름들 = [...판.실패.map((x) => x.이름), ...판.못된건너뜀.map((x) => `${x.이름} (건너뜀: ${x.까닭 || '까닭 없음'})`)];
    for (const 이름 of 이름들.length ? 이름들 : [`(${r.경로} 파일 전체: ${판.까닭.join(' · ')})`]) console.log(`✗ 새 실패: ${r.경로} — ${이름}`);
  }
  const 요약 = 결과.map((r) => { const 판 = 판정들.get(r.경로); return `| ${판.통과함 ? '✓' : '✗'} | ${r.경로} | ${판.셈.통과 ?? '?'}/${판.셈.시험 ?? '?'} | ${판.건너뜀.length} | ${r.초} |`; });
  if (process.env.GITHUB_STEP_SUMMARY) {
    try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### 윈도우 무대 시험 ${번호 + 1}/${수}몫\n\n| | 파일 | 통과 | 건너뜀 | 초 |\n|---|---|---|---|---|\n${요약.join('\n')}\n`); } catch { /* 요약은 덤이다 */ }
  }
  console.log(`\n${깨진.length ? `✗ ${깨진.length}/${결과.length}파일 실패` : `✓ ${결과.length}파일 모두 통과`} · 가장 긴 파일 ${Math.max(...결과.map((r) => r.초))}초`);
  if (!옵션.폴더) try { fs.rmSync(폴더, { recursive: true, force: true }); } catch { /* 러너가 끝나면 지워진다 */ }
  return 깨진.length ? 1 : 0;
}

module.exports = { 목록파일, 목록풀기, 목록읽기, 나누기, tap판정, 돌리기, 인자읽기, 나무끊기, 몫폴더, 파일한도ms, 전체한도ms, 끊음유예ms };

// 끝나지 않은 자식 손잡이가 남아도 작업이 시간 한도까지 매달리지 않게, 판정을 낸 뒤 10초 안에 스스로 나간다(보통은 그 전에 저절로 끝난다)
const 나가기 = (code) => { process.exitCode = code; setTimeout(() => process.exit(code), 10e3).unref(); };
if (require.main === module) main().then(나가기, (e) => { console.error(e && e.stack || e); 나가기(2); });
