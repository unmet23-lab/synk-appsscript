#!/usr/bin/env node
// 사내 전용 SYNK-Motif-Policy-1 포집 CLI. 솔리오에서 쓰는 채점기에는 포집 의존성을 두지 않는다.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { evaluatePhase0Study } from '../packages/motif/src/eval-phase0.mjs';

const usage = '사용법: node tools/모티프선검증포집.mjs --채점 <결과.json> [--출력 <채점.json>]';

function parseArgs(argv) {
  let score, output;
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i], file = argv[i + 1];
    if (flag === '--help' || flag === '-h') return null;
    if (flag !== '--채점' && flag !== '--출력') throw new Error(`알 수 없는 인자: ${flag}\n${usage}`);
    if (!file || file.startsWith('--')) throw new Error(`${flag} 뒤에 파일 경로가 없습니다.`);
    if (flag === '--채점') score = file;
    else output = file;
  }
  if (!score) throw new Error(usage);
  return { score, output };
}

// 입력 원본과 링크를 보호하고 같은 폴더에서 소유자 전용 파일로 원자 교체한다.
function writeOutput(output, text, inputReal, inputStat) {
  const abs = resolve(output);
  const dir = fs.realpathSync(dirname(abs));
  const target = join(dir, basename(abs));
  const platform = process.env.SYNK_MOTIF_CLI_PLATFORM || process.platform;
  function checkTarget() {
    const st = fs.lstatSync(target, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw new Error('출력 경로가 심볼릭 링크입니다(덮어쓰기 거부)');
    if (st?.isDirectory()) throw new Error('출력 경로가 폴더입니다');
    if (target === inputReal ||
        (['win32', 'darwin'].includes(platform) && target.toLowerCase() === inputReal.toLowerCase()) ||
        (st && st.ino !== 0 && st.dev === inputStat.dev && st.ino === inputStat.ino)) {
      throw new Error('출력 경로가 입력 파일과 같습니다(원본 덮어쓰기 거부)');
    }
  }
  checkTarget();
  const tmp = join(dir, `.${basename(abs)}.${process.pid}.${Date.now()}.tmp`);
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try {
      if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600);
      fs.writeFileSync(fd, text, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    if (fs.realpathSync(dirname(abs)) !== dir) throw new Error('출력 폴더 경로가 쓰는 도중 바뀌었습니다.');
    checkTarget();
    fs.renameSync(tmp, target);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

async function captureVerdict(rawScore, result) {
  try {
    const require = createRequire(import.meta.url);
    const { sha256Hex } = require('./lib/cortex-common.cjs');
    const { captureDecisionTrace, flushLearningCaptures } = require('./lib/고유학습포집.js');
    const passed = Boolean(result.pass);
    const failedGateCount = Array.isArray(result.failed) ? result.failed.length : 0;
    await captureDecisionTrace({
      spoolDir: process.env.SYNK_MOTIF_EVAL_SPOOL_DIR,
      source: 'motif_phase0_eval', businessUnit: 'SHIFT', taskSignature: 'motif.phase0_eval.verdict',
      executionLayer: 'L0_CODE', provider: 'motif-phase0-gate',
      stateSnapshot: { passed, failedGateCount }, candidateActions: ['pass_all_gates', 'hold_failed_gate'],
      chosenAction: { verdict: passed ? 'pass_all_gates' : 'hold_failed_gate', failedGateCount },
      seed: 'motif:phase0_eval:' + sha256Hex(JSON.stringify({ inputSha256: sha256Hex(rawScore), pass: passed, failed: result.failed || [] })),
    });
    await flushLearningCaptures();
  } catch { /* 포집 모듈이나 스풀에 문제가 있어도 채점 결과는 유지한다. */ }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args) {
    process.stderr.write(`${usage}\n`);
    return 0;
  }
  const { score, output } = args;
  let rawScore, study, inputReal, inputStat;
  try {
    inputReal = fs.realpathSync(score);
    const fd = fs.openSync(inputReal, 'r');
    try {
      inputStat = fs.fstatSync(fd);
      rawScore = fs.readFileSync(fd, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    study = JSON.parse(rawScore);
  } catch (error) {
    throw new Error(`JSON 파일을 읽지 못했습니다: ${score} (${error.code || error.name})`);
  }
  const result = evaluatePhase0Study(study);
  const text = `${JSON.stringify(result, null, 2)}\n`;
  if (output) {
    try {
      writeOutput(output, text, inputReal, inputStat);
    } catch (error) {
      throw new Error(`--출력 파일을 쓰지 못했습니다: ${output} (${error.message})`);
    }
  } else process.stdout.write(text);
  process.stderr.write(result.pass ? '6대 관문 모두 합격\n' : `불합격 관문: ${result.failed.join(', ')}\n`);
  await captureVerdict(rawScore, result);
  return result.pass ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 2;
}
