'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const { loadConfig, git, write } = require('./inputs.cjs');
const { initialize, defaultState, scheduledWindow } = require('./worker.cjs');
const { resolveHiddenRunAction } = require('../lib/숨김실행찾기.cjs');
const TASK = 'SYNK 조건부 시험';
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
function plan({ state = defaultState(), after, through, ops, pythonw, hiddenRunExe, env = process.env }) {
  if (!state || !ops || !path.isAbsolute(state) || !path.isAbsolute(ops) || [state, ops].some(x => /["\r\n]/.test(x))) throw Error('Use absolute Windows paths without quotes/newlines');
  const normState = path.resolve(state);
  const normOps = path.resolve(ops);
  if (normState.endsWith('\\') || normOps.endsWith('\\')) throw Error('Use absolute Windows paths without quotes/newlines');
  loadConfig(normState);
  const file = path.join(normState, 'queue.json');
  let interval = '';
  if (after !== undefined || through !== undefined) {
    if (![after, through].every(v => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v))) throw Error('Use two full SHA boundaries');
    scheduledWindow(JSON.parse(fs.readFileSync(file, 'utf8')), [after, through]);
    interval = ' --catch-up ' + after + ' ' + through;
  } else if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).items.length) {
    throw Error('Existing queue: specify --after and --through to preserve the catch-up interval');
  }
  const worker = path.join(normOps, 'tools/conditional-qa/worker.cjs');
  const resolved = resolveHiddenRunAction({
    repoRoot: normOps,
    scriptPath: worker,
    limitSeconds: 7200,
    scriptArgs: `--state "${normState}" --idle-only${interval}`,
    pythonwPath: pythonw,
    hiddenRunExe,
    env,
  });
  const execute = resolved.execute;
  if (!execute || !path.isAbsolute(execute) || /["\r\n]/.test(execute)) throw Error('Use absolute Windows paths without quotes/newlines');
  const required = resolved.mode === 'rust' ? [execute, worker] : [execute, resolved.launcher, worker];
  for (const file of required) if (!fs.existsSync(file)) throw Error(`Required installed file is absent: ${file}`);
  const args = resolved.arguments;
  // Priority 4 is normal CPU, I/O and memory priority. The default 7 is below-normal CPU, low I/O and memory priority 2,
  // which every test, server and browser inherits; on a busy PC those processes starved and timed out.
  const script = `$ErrorActionPreference='Stop'\n$action=New-ScheduledTaskAction -Execute ${quote(execute)} -Argument ${quote(args)} -WorkingDirectory ${quote(normOps)}\n` +
    `$trigger=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)\n` +
    `$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew -Priority 4\n` +
    `$principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited\n` +
    `Register-ScheduledTask -TaskName ${quote(TASK)} -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'SYNK trusted master: complete registered local test coverage and publish exact-commit status' -Force | Out-Null\n` +
    `Get-ScheduledTask -TaskName ${quote(TASK)} | Select-Object TaskName,State | ConvertTo-Json -Compress\n`;
  return { task: TASK, state: normState, ops: normOps, pythonw, execute, mode: resolved.mode, args, script };
}
function install(options) {
  const result = plan(options);
  if (!options.apply) return result;
  if (process.platform !== 'win32') throw Error('This local verifier needs Windows');
  initialize(result.state, options.firstCommit);
  const installed = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(result.script, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  write(path.join(result.state, 'installation.json'), { ...result, script: undefined, installedAt: new Date().toISOString(), firstCommit: options.firstCommit, opsCommit: git(result.ops, ['rev-parse', 'HEAD']), installed });
  return { task: TASK, installed: true, firstCommit: options.firstCommit };
}
if (require.main === module) {
  const args = process.argv.slice(2), value = name => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    if (i !== args.lastIndexOf(name) || !args[i + 1] || args[i + 1].startsWith('--')) throw Error('Missing or duplicate option: ' + name);
    return args[i + 1];
  };
  try {
    if (args.some(arg => /^--(?:after|through)=/.test(arg))) throw Error('Provide catch-up boundaries as separate arguments');
    console.log(JSON.stringify(install({ state: value('--state') || defaultState(), ops: value('--ops'), after: value('--after'), through: value('--through'), pythonw: value('--pythonw'), hiddenRunExe: value('--hidden-run'), firstCommit: value('--first'), apply: args.includes('--apply') }), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { TASK, plan, install };
