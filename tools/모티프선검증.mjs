#!/usr/bin/env node
/**
 * 모티프 0단계 선검증 하네스 CLI(SYNK 모티프 2단계 설계서 5절 — CA14 · GA18~GA20).
 *
 *   node tools/모티프선검증.mjs --계획표 <참가자.json> [--과업수 10] [--씨앗 20261207] [--출력 <배정표.json>]
 *   node tools/모티프선검증.mjs --채점 <결과.json> [--출력 <채점.json>]
 *   node tools/모티프선검증.mjs --합성점검 [--씨앗 20261207] [--출력 <점검.json>]
 *
 * - --계획표: 참가자 목록(배열 또는 { participants: [...] } 또는 { count: 12 })으로 5조건 균형 라틴 방진 배정표를 만든다.
 *   참가자마다 과업의 50% 이상을 「지난 한 달 실제 과업 · 안내 뒤 공개」로, 2건 이상을 「무지정 교차 과업」으로 둔다.
 * - --채점: 6대 수치 관문을 채점한다. 결측 · 0건은 무조건 불합격이며 하나라도 불합격이면 종료 코드 1.
 * - --합성점검: 지어낸 12명 드라이런이 합격하고 6종 반례가 각자 지정 관문에서 불합격하는지 확인한다(모두 맞으면 종료 0).
 * - 지원하지 않는 선택지 조합(--채점 + --과업수/--씨앗, --합성점검 + --과업수)은 종료 코드 2로 거절한다(E1).
 * - --출력은 심볼릭 링크면 거절하고, 같은 폴더 임시 파일(wx)에 쓴 뒤 rename으로 원자 교체한다(GE1). 쓰기 실패는 종료 코드 2(E2).
 *   부모 폴더를 실제 경로로 풀어 그 안에 임시 파일을 만들고 실제 경로로 rename하며, 직전에 부모 경로 · 대상이
 *   입력 파일(실제 경로 · dev/ino)로 바뀌지 않았는지 다시 확인한다(GA13). POSIX 출력 파일은
 *   신규 · 갱신 구분 없이 항상 소유자 전용 0600으로만 원자 생성 · 교체한다(GA6 · r5 GA5 · GA6).
 *   임시 파일은 열자마자 정리 대상으로 표시해 쓰기 실패(ENOSPC 등)에도 남기지 않는다(GA7).
 * - 종료는 process.exitCode로만 정해 표준 출력이 파이프로 끝까지 흘러간 뒤 자연 종료한다(GE2).
 * - 사람 자료를 내보내거나 외부로 보내지 않는다. 결과는 표준 출력 JSON(또는 --출력 파일)뿐이다.
 */
import {
  closeSync,
  constants,
  existsSync,
  fchmodSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  createLatinSquareAssignments,
  evaluatePhase0Study,
  runPhase0SyntheticSelfCheck,
} from '../packages/motif/src/eval-phase0.mjs';

// GE2: process.exit()는 파이프로 넘기는 stdout 버퍼를 자를 수 있으므로 종료 코드만 정하고 예외로 흐름을 끊는다.
class CliExit extends Error {
  constructor(code) { super(`exit ${code}`); this.exitCode = code; }
}
function exit(code) {
  throw new CliExit(code);
}

function usage(code = 2) {
  process.stderr.write([
    '사용법:',
    '  node tools/모티프선검증.mjs --계획표 <참가자.json> [--과업수 10] [--씨앗 20261207] [--출력 <배정표.json>]',
    '  node tools/모티프선검증.mjs --채점 <결과.json> [--출력 <채점.json>]',
    '  node tools/모티프선검증.mjs --합성점검 [--씨앗 20261207] [--출력 <점검.json>]',
    '',
  ].join('\n'));
  exit(code);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  exit(2);
}

// GG1: 파일 인수가 빠졌거나 다음 토큰이 다른 선택지(--…)이면 조용히 undefined로 넘기지 않고 즉시 오류 종료
function fileArg(argv, i, flag) {
  const v = argv[i + 1];
  if (typeof v !== 'string' || v === '' || v.startsWith('--')) fail(`${flag} 뒤에 파일 경로가 없습니다.`);
  return v;
}

// GA36: 숫자 인수(--과업수 · --씨앗)는 다음 토큰이 없거나 다른 선택지(--…)이거나 유한 정수가 아니면 즉시 오류 종료
function numArg(argv, i, flag) {
  const v = argv[i + 1];
  if (typeof v !== 'string' || v === '' || v.startsWith('--')) fail(`${flag} 뒤에 숫자가 없습니다.`);
  if (!/^-?\d+$/.test(v.trim())) fail(`${flag} 값은 정수여야 합니다: ${v}`);
  const n = Number(v);
  if (!Number.isSafeInteger(n)) fail(`${flag} 값은 정수여야 합니다: ${v}`);
  return n;
}

// GA37: 같은 파일인지 — 실제 경로(심볼릭 링크 해소) · (dev, ino) · Windows/macOS 대소문자 비구분까지 본다
function realOrResolved(p) {
  const abs = resolve(p);
  try { return realpathSync.native ? realpathSync.native(abs) : realpathSync(abs); } catch {}
  // 출력 파일이 아직 없으면 부모 폴더만 실제 경로로 풀고 이름을 붙인다
  try { return join(realpathSync(dirname(abs)), basename(abs)); } catch { return abs; }
}
// 시험용: SYNK_MOTIF_CLI_PLATFORM으로 대소문자 비구분 판정 플랫폼을 바꿔 볼 수 있다(win32 · darwin만 의미 있음)
const CLI_PLATFORM = ['win32', 'darwin'].includes(process.env.SYNK_MOTIF_CLI_PLATFORM) ? process.env.SYNK_MOTIF_CLI_PLATFORM : process.platform;
function sameFilePath(a, b, platform = CLI_PLATFORM) {
  const ra = realOrResolved(a), rb = realOrResolved(b);
  if (ra === rb) return true;
  if (existsSync(ra) && existsSync(rb)) {
    try {
      const sa = statSync(ra), sb = statSync(rb);
      if (sa.ino !== 0 && sa.dev === sb.dev && sa.ino === sb.ino) return true;
    } catch {}
  }
  if (platform === 'win32' || platform === 'darwin') return ra.toLowerCase() === rb.toLowerCase();
  return false;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--합성점검') out.selfCheck = true;
    else if (a === '--계획표') out.plan = fileArg(argv, i++, a);
    else if (a === '--채점') out.score = fileArg(argv, i++, a);
    else if (a === '--과업수') out.tasks = numArg(argv, i++, a);
    else if (a === '--씨앗') out.seed = numArg(argv, i++, a);
    else if (a === '--출력') out.output = fileArg(argv, i++, a);
    else if (a === '--help' || a === '-h') usage(0);
    else { process.stderr.write(`알 수 없는 인자: ${a}\n`); usage(); }
  }
  return out;
}

// GA13: 읽은 입력 파일의 실제 경로와 (dev, ino)를 기록해 두었다가 출력 직전 대조한다(부모 별칭 교체 TOCTOU 방어)
const protectedInputs = [];
function readJson(file) {
  if (!file) usage();
  let fd = null;
  try {
    fd = openSync(resolve(file), 'r');
    const st = fstatSync(fd);
    let real = resolve(file);
    try { real = realpathSync(resolve(file)); } catch {}
    protectedInputs.push({ dev: st.dev, ino: st.ino, real });
    const text = readFileSync(fd, 'utf8');
    closeSync(fd);
    fd = null;
    return JSON.parse(text);
  } catch (error) {
    if (fd !== null) { try { closeSync(fd); } catch {} }
    process.stderr.write(`JSON 파일을 읽지 못했습니다: ${file} (${error.code || error.name})\n`);
    exit(2);
  }
}

// GE1: 출력 경로가 심볼릭 링크면 거절(링크 너머 임의 파일 덮어쓰기 차단)
function rejectSymlinkOutput(output) {
  let st = null;
  try { st = lstatSync(resolve(output)); } catch (error) {
    if (error?.code !== 'ENOENT') fail(`--출력 경로를 확인하지 못했습니다: ${output} (${error.code || error.name})`);
  }
  if (st?.isSymbolicLink()) fail(`--출력 경로가 심볼릭 링크입니다(덮어쓰기 거부): ${output}`);
  if (st?.isDirectory()) fail(`--출력 경로가 폴더입니다: ${output}`);
}

function codedError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}
const pathKey = p => (CLI_PLATFORM === 'win32' || CLI_PLATFORM === 'darwin' ? p.toLowerCase() : p);

// GA13: 해석된 실제 대상 경로가 입력 파일(실제 경로 · dev/ino)이거나 심볼릭 링크 · 폴더면 거부하고, 기존 파일 stat을 돌려준다.
function checkFinalTarget(finalTarget, inputs) {
  if (inputs.some(p => pathKey(p.real) === pathKey(finalTarget))) throw codedError('EINPUT', '출력 경로가 입력 파일과 같습니다(원본 덮어쓰기 거부)');
  let st = null;
  try { st = lstatSync(finalTarget); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
  if (!st) return null;
  if (st.isSymbolicLink()) throw codedError('ESYMLINK', '출력 경로가 심볼릭 링크로 바뀌었습니다(덮어쓰기 거부)');
  if (st.isDirectory()) throw codedError('EISDIR', '출력 경로가 폴더입니다');
  if (st.ino !== 0 && inputs.some(p => p.ino !== 0 && p.dev === st.dev && p.ino === st.ino)) {
    throw codedError('EINPUT', '출력 경로가 입력 파일과 같습니다(원본 덮어쓰기 거부)');
  }
  return st;
}

// GE1 · E2 · GA6 · GA7 · GA13 · r5 GA5 · GA6: 실제 부모 폴더 안 고유 임시 파일(O_EXCL, 0600)에 쓴 뒤
// 직전 재확인 + 실제 경로 rename 원자 교체. POSIX에서는 그룹 · 타인 비트(0077)를 절대 복원하지 않아
// setgid 폴더 그룹 노출 및 부모 기본 POSIX ACL 마스크 개방을 구조적으로 차단한다.
// 실패하면 열린 fd를 닫고 임시 파일을 지운 뒤 stderr + 종료 코드 2.
function writeOutputAtomic(output, text, inputs = protectedInputs) {
  const abs = resolve(output);
  let tmp = null;
  let fd = null;
  let createdTmp = false;
  try {
    const dirReal = realpathSync(dirname(abs));
    const finalTarget = join(dirReal, basename(abs));
    checkFinalTarget(finalTarget, inputs);
    tmp = join(dirReal, `.${basename(abs)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
    // r5 GA5 · GA6: 신규 · 갱신 모두 소유자 전용 0600 고정(fchmodSync로 umask · 기본 ACL 마스크 영향까지 차단)
    fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    createdTmp = true; // GA7: 열자마자 정리 대상(뒤이은 쓰기 실패에도 임시 파일을 남기지 않는다)
    if (process.platform !== 'win32') fchmodSync(fd, 0o600);
    writeFileSync(fd, text, 'utf8');
    closeSync(fd);
    fd = null;
    // GA13: rename 직전 부모 별칭이 다른 폴더(예: 입력 폴더)로 바뀌지 않았는지, 대상이 여전히 안전한지 다시 확인
    if (realpathSync(dirname(abs)) !== dirReal) throw codedError('EDIRCHANGED', '출력 폴더 경로가 쓰는 도중 바뀌었습니다(덮어쓰기 거부)');
    checkFinalTarget(finalTarget, inputs);
    renameSync(tmp, finalTarget); // 별칭이 아니라 해석된 실제 경로로 교체
    createdTmp = false;
  } catch (error) {
    if (fd !== null) { try { closeSync(fd); } catch {} }
    if (createdTmp && tmp) { try { rmSync(tmp, { force: true }); } catch {} }
    fail(`--출력 파일을 쓰지 못했습니다: ${output} (${error?.code || error?.name}: ${error?.message})`);
  }
}

function emit(value, output) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (output) writeOutputAtomic(output, text);
  else process.stdout.write(text);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const modes = [args.selfCheck, args.plan, args.score].filter(Boolean).length;
  if (modes !== 1) usage();
  // E1: 방식마다 실제로 쓰는 선택지만 허용한다(조용히 무시하지 않음)
  //   --계획표: --과업수 · --씨앗 · --출력 / --채점: --출력 / --합성점검: --씨앗 · --출력
  if (args.score && (args.tasks !== undefined || args.seed !== undefined)) fail('--채점은 --과업수 · --씨앗을 지원하지 않습니다.');
  if (args.selfCheck && args.tasks !== undefined) fail('--합성점검은 --과업수를 지원하지 않습니다.');
  // GE1: 심볼릭 링크 · 폴더 출력 경로는 쓰기 전에 거절
  if (args.output) rejectSymlinkOutput(args.output);
  // GG2: --출력 경로가 입력 파일(--계획표 · --채점)과 같으면 원본 덮어쓰기를 거부
  if (args.output) {
    for (const inPath of [args.plan, args.score]) {
      if (inPath && sameFilePath(args.output, inPath)) fail(`--출력 경로가 입력 파일과 같습니다(원본 덮어쓰기 거부): ${args.output}`);
    }
  }

  if (args.selfCheck) {
    const r = runPhase0SyntheticSelfCheck({ seed: Number.isSafeInteger(args.seed) ? args.seed : 20261207 });
    const lines = [
      `라틴 방진 배정표: ${r.plan_ok ? '통과' : '실패'}`,
      `합성 12명 드라이런: ${r.baseline.pass ? '합격' : `불합격(${r.baseline.failed.join(', ')})`}`,
      ...r.counterexamples.map(c => `반례 「${c.name}」: ${c.ok ? '기대대로 불합격' : '기대와 다름'} (불합격 관문: ${c.failed.join(', ') || '없음'})`),
      `합성점검 결과: ${r.ok ? '통과' : '실패'}`,
    ];
    process.stdout.write(`${lines.join('\n')}\n`);
    // E1: --출력이 있으면 점검 결과 JSON을 안전 기록한다
    if (args.output) emit(r, args.output);
    exit(r.ok ? 0 : 1);
  }

  if (args.plan) {
    const input = readJson(args.plan);
    const participants = Array.isArray(input) ? input : Array.isArray(input?.participants) ? input.participants : Number.isSafeInteger(input?.count) ? input.count : null;
    if (participants === null) { process.stderr.write('참가자 목록(배열 · participants · count)을 찾지 못했습니다.\n'); exit(2); }
    let plan;
    try {
      plan = createLatinSquareAssignments({ participants, tasksPerParticipant: Number.isSafeInteger(args.tasks) ? args.tasks : 10, seed: Number.isSafeInteger(args.seed) ? args.seed : 20261207 });
    } catch (error) {
      process.stderr.write(`배정표를 만들지 못했습니다: ${error.message}\n`);
      exit(2);
    }
    emit(plan, args.output);
    exit(plan.validation.ok ? 0 : 1);
  }

  if (args.score) {
    const result = evaluatePhase0Study(readJson(args.score));
    emit(result, args.output);
    process.stderr.write(result.pass ? '6대 관문 모두 합격\n' : `불합격 관문: ${result.failed.join(', ')}\n`);
    exit(result.pass ? 0 : 1);
  }
}

// r5 GA3: 전용 실행 CLI이므로 심볼릭 링크 경유 실행 등 경로 비교 오판 없이 항상 main()을 직접 실행한다
try {
  main();
} catch (error) {
  if (error instanceof CliExit) process.exitCode = error.exitCode;
  else {
    process.stderr.write(`예기치 못한 오류: ${error?.stack || error}\n`);
    process.exitCode = 2;
  }
}
