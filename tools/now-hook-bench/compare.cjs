'use strict';

// Two new processes see the same transcript and commit on each pair. Only the temporary
// repository and session folders are writable. No hook registration is required.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const args = process.argv.slice(2);
function option(name, fallback) {
  const at = args.indexOf(name);
  if (at < 0) return fallback;
  if (!args[at + 1]) throw new Error(name + ' 값이 필요합니다.');
  return args[at + 1];
}
const source = path.resolve(option('--repo', path.join(__dirname, '../..')));
const binary = path.resolve(option('--binary', require('../lib/cargo-artifact.cjs').releasePath(__dirname, 'synk-now-hook-bench' + (process.platform === 'win32' ? '.exe' : ''))));
const nodeHook = path.resolve(option('--hook', path.join(__dirname, '../지금상태.js')));
const launcher = args.includes('--launcher');
const requireTarget = args.includes('--require-target');
const pairs = Number(option('--pairs', '12'));
if (!Number.isSafeInteger(pairs) || pairs < 4) throw new Error('비교 회차는 4회 이상이어야 합니다.');
const priority = option('--priority', 'normal');
if (!['normal', 'below'].includes(priority)) throw new Error('priority must be normal or below');
if (priority === 'below') os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const output = option('--output');
if (output && fs.existsSync(output)) throw new Error('새 결과 파일 이름을 지정하세요.');
function git(dir, ...args) {
  return cp.execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', windowsHide: true }).trim();
}
const head = git(source, 'rev-parse', '--verify', option('--revision', 'HEAD') + '^{commit}');
const started = option('--start', new Date((Number(git(source, 'show', '-s', '--format=%ct', head)) - 86400) * 1000).toISOString());
const targetPath = option('--path', 'tools/지금상태.js');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-now-compare-'));
const root = path.join(scratch, 'SYNK-appsscript');
const nodeState = path.join(scratch, 'node-state');
const rustState = path.join(scratch, 'rust-state');
const timestamp = new Date().toISOString();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const binaryHash = hash(fs.readFileSync(binary));
const logPath = name => name === 'node' ? path.join(nodeState, '기록.jsonl')
  : launcher ? path.join(rustState, '기록.jsonl') : path.join(rustState, 'rust-prototype', '벤치.jsonl');
const samples = [];

function createTranscript(kind) {
  const file = path.join(scratch, kind + '.jsonl');
  const fd = fs.openSync(file, 'wx');
  try {
    for (let i = 0; i < 3840; i++) {
      fs.writeSync(fd, JSON.stringify({ type:'user', benchRow:i, timestamp:started,
        message:{ content:'고정된 여기까지의 기록. '.repeat(145) } }) + '\n');
    }
    fs.writeSync(fd, JSON.stringify({ type:'assistant', timestamp:started, cwd:root,
      message:{ content:[{ type:'tool_use', name:kind === 'edit' ? 'Edit' : 'Read', input:{ file_path:targetPath } }] } }) + '\n');
  } finally { fs.closeSync(fd); }
  return file;
}
function run(name, kind, file, i) {
  const startup = kind === 'startup';
  const viaNode = name === 'node' || launcher;
  const command = viaNode ? process.execPath : binary;
  const flags = viaNode ? (startup ? ['-e',''] : [nodeHook]) : (startup ? [] : ['--repo',root,'--state-dir',rustState]);
  const env = { ...process.env, SYNK_지금상태폴더:name === 'node' ? nodeState : rustState,
    SYNK_지금상태뿌리:root, SYNK_지금상태_받은때검사:'1', SYNK_NOW_HOOK_ENGINE:name, SYNK_NOW_HOOK_BINARY:binary };
  const input = startup ? '' : JSON.stringify({ cwd:root, session_id:kind, transcript_path:file, hook_event_name:'SessionStart', source:'resume' });
  const start = performance.now();
  const child = cp.spawnSync(command, flags, { env, input, windowsHide:true, timeout:30000, maxBuffer:2*1024*1024 });
  const elapsed = performance.now() - start;
  if (child.error || child.status !== 0) throw new Error(`${name} ${kind} 실행 실패 (exit=${child.status}, signal=${child.signal}): ` +
    (child.error?.message || child.stderr?.toString().slice(0,300)));
  const record = startup ? null : JSON.parse(fs.readFileSync(logPath(name),'utf8').trimEnd().split('\n').at(-1));
  if (record?.오류) throw new Error(`${name} ${kind} #${i+1}: ${record.오류} (Rust폴백=${record.Rust폴백 ?? '없음'}, Git 시간 초과=${record.git시간초과 ?? 0})`);
  if (!startup && launcher && name === 'rust' && record.엔진 !== 'rust')
    throw new Error('측정 중 Rust가 Node로 폴백했습니다: ' + (record.Rust폴백 || '실행 기록 확인'));
  samples.push({ name, kind, pair:i + 1, wallMs:Math.round(elapsed * 10) / 10,
    hookMs:record?.ms, reason:record?.까닭, gitCLI:record?.gitCLI,
    timeout:startup ? null : record.git시간초과 ?? (name === 'node' ? 0 : null),
    outputBytes:child.stdout.length, outputHash:hash(child.stdout) });
  return { bytes:child.stdout, reason:record?.까닭 };
}
function distribution(values) {
  const ordered = [...values].sort((a,b) => a-b);
  const q = p => ordered[Math.ceil(ordered.length*p)-1];
  return { p50:q(0.5), p90:q(0.9) };
}
try {
  fs.mkdirSync(root);
  git(root,'init','-q');
  const objects = git(source,'rev-parse','--path-format=absolute','--git-path','objects');
  fs.writeFileSync(path.join(root,'.git/objects/info/alternates'),objects + '\n');
  git(root,'update-ref','--no-deref','HEAD',head);
  fs.writeFileSync(path.join(root,'.git/FETCH_HEAD'),head + '\n');
  const cases = new Map([['startup',null],['no-place',createTranscript('no-place')],['edit',createTranscript('edit')]]);
  const mismatches = [];
  for (let i = 0; i < pairs; i++) {
    for (const [kind,file] of cases) {
      if (file) fs.appendFileSync(file,JSON.stringify({ type:'user', timestamp:started, message:{ content:'같은 추가 기록 ' + i } }) + '\n');
      const order = i % 2 ? ['rust','node'] : ['node','rust'];
      const first = run(order[0],kind,file,i), second = run(order[1],kind,file,i);
      if (!first.bytes.equals(second.bytes) || first.reason !== second.reason) mismatches.push({ kind,pair:i+1 });
    }
  }
  const summary = {};
  for (const kind of cases.keys()) {
    summary[kind] = {};
    for (const name of ['node','rust']) {
      const rows = samples.filter(r => r.name === name && r.kind === kind);
      summary[kind][name] = { wallMs:distribution(rows.map(r => r.wallMs)), firstMs:rows[0].wallMs,
        repeatedMs:distribution(rows.slice(1).map(r => r.wallMs)),
        timeouts:rows[0].timeout === null ? null : rows.reduce((n,r)=>n+r.timeout,0) };
    }
  }
  const injected = samples.filter(r => r.kind === 'edit' && r.name === 'node' && r.outputBytes).length;
  const hooks = samples.filter(r => r.name === 'rust' && r.kind !== 'startup');
  const wallMs = distribution(hooks.map(r => r.wallMs));
  const timeouts = hooks.every(r => Number.isInteger(r.timeout)) ? hooks.reduce((sum,r) => sum + r.timeout, 0) : null;
  const target = { wallMs, timeouts, met:wallMs.p50 < 500 && wallMs.p90 < 1500 && timeouts === 0 };
  if (hash(fs.readFileSync(binary)) !== binaryHash) throw new Error('측정하는 동안 실행 파일이 바뀌었습니다.');
  const result = { startedAt:timestamp, finishedAt:new Date().toISOString(), head, sessionStart:started, targetPath,
    pairs, priority, launcher, target, measuredPriority:os.getPriority(), node:process.version, binaryHash,
    injected, mismatches, summary, samples };
  if (output) fs.writeFileSync(output, JSON.stringify(result,null,2)+'\n', {flag:'wx'});
  console.log(JSON.stringify({pairs,priority,launcher,injected,mismatches,summary,target},null,2));
  if (mismatches.length || injected !== pairs || (requireTarget && !target.met)) process.exitCode = 1;
} finally {
  fs.rmSync(scratch, {recursive:true,force:true,maxRetries:3,retryDelay:100});
}
