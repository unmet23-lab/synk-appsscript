'use strict';

const {
  EXIT, LoopExit, defaultStopFile, repoWriteGuard,
} = require('./sanctuary.cjs');
const {
  recoverOrRollbackWal,
} = require('./win32-wal-legacy.cjs');
const {
  runWorkerReviewLoop, runShell,
} = require('./runner.cjs');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// ───────────────────────── CLI ─────────────────────────

function parseArgs(argv) {
  const o = {};
  const errors = [];
  const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) { errors.push(`${a} 값 없음`); return ''; } i += 1; return v; };
    switch (a) {
      case '--대상': o.allowedPaths = list(val()); break;
      case '--시험경로': o.testPaths = list(val()); break;
      case '--문맥경로': o.contextPaths = list(val()); break;
      case '--워커': o.workerCommand = val(); break;
      case '--검수': o.reviewCommand = val(); break;
      case '--지시': o.prompt = val(); break;
      case '--최대회차': o.maxRounds = Number(val()); break;
      case '--P1문턱': o.p1Threshold = Number(val()); break;
      case '--최대줄': o.maxPatchLines = Number(val()); break;
      case '--최대파일': o.maxChangedFiles = Number(val()); break;
      case '--명령제한ms': o.shellTimeoutMs = Number(val()); break;
      case '--저장소': o.repoRoot = val(); break;
      case '--읽기전용nm': o.readonlyNm = val(); break;
      case '--복구': o.recover = val(); break;
      case '--json': o.json = true; break;
      case '--저무결성끔': o.lowIntegrity = false; break;
      default: errors.push(`모르는 인자: ${a}`);
    }
  }
  return { o, errors };
}

const parseCli = parseArgs;

function checkCommand(res, stage) {
  if (res.stopped) throw new LoopExit(EXIT.STOP, 'stop_file', { stage });
  const details = { stage, status: res.status, signal: res.signal, timedOut: res.timedOut,
    error: res.error?.message, stderr: res.stderr.slice(-2000) };
  if (res.timedOut) throw new LoopExit(EXIT.WORKER, stage + '_timeout', details);
  if (res.error || res.signal || res.status !== 0) throw new LoopExit(EXIT.WORKER, stage + '_failed', details);
}

async function main(argv = process.argv.slice(2)) {
  const { o, errors } = parseArgs(argv);
  const print = (r) => {
    if (o.json) process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
    else process.stdout.write(`워커검수루프 종료 ${r.code}: ${r.reason || ''}\n`);
    return r.code;
  };
  if (errors.length) return print({ code: EXIT.ARG, reason: errors.join('; ') });
  const repoRoot = path.resolve(o.repoRoot || process.cwd());
  if (o.recover !== undefined && o.recover !== null) {
    if (!/^[\w-]+$/.test(o.recover)) return print({ code: EXIT.ARG, reason: 'bad_run_id' });
    const r = recoverOrRollbackWal({ repoRoot, runId: o.recover });
    return print({ ...r, reason: r.reason || (r.code === EXIT.PASS ? 'recovered' : 'recover_failed') });
  }
  if (!o.workerCommand || !o.reviewCommand) return print({ code: EXIT.ARG, reason: '--워커 와 --검수 명령이 필요하다' });
  const shell = async (stage, command, workDir, env, extra) => {
    const guarded = repoWriteGuard.getStore();
    // CLI가 만든 파일과 회차만 신뢰 환경에 추가한다.
    const res = await repoWriteGuard.run({ ...guarded, loopEnv: { ...guarded.loopEnv, ...extra } }, () =>
      runShell(command, { cwd: workDir, env: { ...env, ...extra }, timeoutMs: o.shellTimeoutMs, stopFilePath: defaultStopFile(repoRoot) }));
    checkCommand(res, stage);
    return res;
  };
  const r = await runWorkerReviewLoop({
    ...o,
    repoRoot,
    runWorker: async ({ workDir, round, findings, prompt, env }) => {
      const io = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-loop-io-')); // GF3: run 폴더에는 쓰지 못한다
      try {
        const promptFile = path.join(io, `prompt-${round}.txt`);
        const findingsFile = path.join(io, `findings-${round}.json`);
        fs.writeFileSync(promptFile, prompt || '', 'utf8');
        fs.writeFileSync(findingsFile, JSON.stringify(findings || [], null, 2), 'utf8');
        await shell('worker', o.workerCommand, workDir, env,
          { SYNK_LOOP_PROMPT_FILE: promptFile, SYNK_LOOP_FINDINGS_FILE: findingsFile, SYNK_LOOP_ROUND: String(round) });
        return { ok: true };
      } finally { fs.rmSync(io, { recursive: true, force: true }); }
    },
    runReview: async ({ workDir, round, env }) => {
      const res = await shell('review', o.reviewCommand, workDir, env, { SYNK_LOOP_ROUND: String(round) });
      return JSON.parse(res.stdout);
    },
  });
  return print(r);
}

module.exports = {
  parseArgs, parseCli, main,
};
