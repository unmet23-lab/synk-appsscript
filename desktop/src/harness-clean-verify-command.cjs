'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { trackProcess } = require('./write-guard.cjs');
const { fileURLToPath } = require('node:url');
const { execFile, spawn } = require('node:child_process');

const MAX_LOG_BYTES = 32 * 1024;
const WINDOWS = process.platform === 'win32';

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function toolPath(sourceRoot) {
  const paths = (process.env.PATH || '').split(path.delimiter).filter(path.isAbsolute);
  return [...new Set(paths.flatMap(directory => {
    try {
      const actual = fs.realpathSync.native(directory);
      return isWithin(sourceRoot, actual) ? [] : [actual];
    } catch {
      return [];
    }
  }))];
}

function installedCommand(file, args, directories, sourceRoot, runtime = process) {
  if (typeof file !== 'string' || !file || file.includes('\0')) throw new Error('Invalid command executable');
  if (!Array.isArray(args) || !args.every(arg => typeof arg === 'string' && !arg.includes('\0'))) {
    throw new Error('Command args must be an array of strings');
  }
  for (const arg of args) {
    const equal = arg.startsWith('-') ? arg.indexOf('=') : -1;
    let value = equal < 0 ? arg : arg.slice(equal + 1);
    if (value.startsWith('file://')) value = fileURLToPath(value);
    if (path.isAbsolute(value)) {
      const actual = fs.existsSync(value) ? fs.realpathSync.native(value) : path.resolve(value);
      if (isWithin(sourceRoot, actual)) throw new Error('Use a copy-relative command argument');
    } else {
      const normalized = path.normalize(value);
      if (normalized === '..' || normalized.startsWith('..' + path.sep)) {
        throw new Error('Command argument escapes the verification directory');
      }
    }
  }
  const electron = Boolean(runtime.versions.electron);
  if (file === 'node' || (WINDOWS && file.toLowerCase() === 'node.exe')) {
    file = electron ? 'node' : runtime.execPath;
  }
  // Do not ask cmd.exe to interpret argv just to run the standard npm launcher.
  if (WINDOWS && /^(?:npm|npm\.cmd)$/i.test(file)) {
    const node = installedCommand('node', [], directories, sourceRoot, runtime).file;
    const cli = path.join(path.dirname(node), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (!fs.existsSync(cli) || isWithin(sourceRoot, fs.realpathSync.native(cli))) throw new Error('Installed npm CLI unavailable');
    file = node;
    args = [cli, ...args];
  }
  if (!path.isAbsolute(file) && !/^[A-Za-z0-9_+-][A-Za-z0-9_.+-]*$/.test(file)) {
    throw new Error('Use an installed executable and separate args');
  }
  const candidates = path.isAbsolute(file) ? [file] : directories.map(dir => {
    const name = WINDOWS && !path.extname(file) ? file + '.exe' : file;
    return path.join(dir, name);
  });
  for (const candidate of candidates) {
    let actual;
    try {
      actual = fs.realpathSync.native(candidate);
      if (!fs.statSync(actual).isFile()) continue;
      fs.accessSync(actual, fs.constants.X_OK);
    } catch {
      continue;
    }
    if (isWithin(sourceRoot, actual) || (WINDOWS && !/\.(exe|com)$/i.test(actual))) {
      throw new Error('Command must be an installed native tool outside the project');
    }
    if (electron && path.relative(fs.realpathSync.native(runtime.execPath), actual) === '') {
      throw new Error('The Electron app executable cannot serve as a verification CLI');
    }
    return { file: actual, args: [...args] };
  }
  throw new Error('Installed executable not found: ' + file);
}

function stageEnvironment(home, cwd, directories) {
  const env = {
    PATH: directories.join(path.delimiter), HOME: home, USERPROFILE: home,
    TMP: home, TEMP: home, TMPDIR: home, APPDATA: home, LOCALAPPDATA: home,
    XDG_CACHE_HOME: home, XDG_CONFIG_HOME: home, NPM_CONFIG_CACHE: home,
    GIT_CEILING_DIRECTORIES: path.dirname(cwd), GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'), CI: '1',
  };
  for (const name of ['SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'LANG', 'LC_ALL']) {
    if (process.env[name]) env[name] = process.env[name];
  }
  return env;
}

function capture(stream) {
  const chunks = [];
  let bytes = 0;
  stream.on('data', chunk => {
    if (bytes < MAX_LOG_BYTES) chunks.push(chunk.subarray(0, MAX_LOG_BYTES - bytes));
    bytes += chunk.length;
  });
  return () => Buffer.concat(chunks).toString('utf8') + (bytes > MAX_LOG_BYTES ? '\n[output truncated]' : '');
}

function stopTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve(false);
  if (!WINDOWS) {
    try {
      process.kill(-child.pid, 'SIGKILL');
      return Promise.resolve(true);
    } catch {
      child.kill('SIGKILL');
      return Promise.resolve(false);
    }
  }
  const systemRoot = process.env.SystemRoot || process.env.WINDIR;
  if (!systemRoot || !path.isAbsolute(systemRoot)) {
    child.kill('SIGKILL');
    return Promise.resolve(false);
  }
  const killer = path.join(systemRoot, 'System32', 'taskkill.exe');
  return new Promise(resolve => {
    execFile(killer, ['/T', '/F', '/PID', String(child.pid)], {
      shell: false, windowsHide: true, timeout: 5000,
    }, error => {
      if (error && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      resolve(!error);
    });
  });
}

async function stopLingeringGroup(pid, signalGroup) {
  try {
    signalGroup(-pid, 0);
    // Helpers may still be draining buffered work as their parent exits.
    await new Promise(resolve => setTimeout(resolve, 250));
    signalGroup(-pid, 0);
    signalGroup(-pid, 'SIGKILL');
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

function windowsTool(...parts) {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR;
  if (!systemRoot || !path.isAbsolute(systemRoot)) throw new Error('Windows system directory unavailable');
  return path.join(systemRoot, 'System32', ...parts);
}

function execTool(file, args, timeout = 15000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { shell: false, windowsHide: true, timeout, maxBuffer: 1024 * 1024 }, (error, stdout) => {
      if (error) reject(error);
      else resolve(String(stdout));
    });
  });
}

function windowsChildrenScript(pid) {
  const parentPid = Number(pid);
  if (!Number.isSafeInteger(parentPid) || parentPid <= 0) throw new Error('Invalid parent PID');
  // [wmisearcher] is built into .NET; Get-CimInstance first loads CimCmdlets, which can take over
  // 15 seconds on a cold, busy CI runner. CreationDate stays the raw DMTF string: converting it to a
  // local DateTime in PowerShell loses the offset and shifts an hour inside the repeated DST hour.
  return "([wmisearcher]'SELECT ProcessId,CreationDate FROM Win32_Process WHERE ParentProcessId=" + parentPid + "').Get() | " +
    "ForEach-Object { if ($_.CreationDate) { '{0} {1}' -f $_.ProcessId, $_.CreationDate } }";
}

const DMTF_LINE = /^(\d+)\s+(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.(\d{6})([+-])(\d{3})$/;

// "YYYYMMDDHHMMSS.ffffff±mmm" (offset in minutes east of UTC) -> UTC microseconds, or null if invalid.
function dmtfToUtcMicros(parts) {
  const [year, month, day, hour, minute, second] = parts.slice(0, 6).map(Number);
  const micros = Number(parts[6]);
  const sign = parts[7] === '-' ? -1 : 1;
  const offsetMin = Number(parts[8]);
  if (offsetMin > 840) return null;
  const baseUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const d = new Date(baseUtcMs);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day ||
    d.getUTCHours() !== hour || d.getUTCMinutes() !== minute || d.getUTCSeconds() !== second) return null;
  const utcMs = baseUtcMs - sign * offsetMin * 60_000;
  return BigInt(utcMs) * 1000n + BigInt(micros);
}

// Lines are "<pid> <DMTF CreationDate>"; only processes created at or after sinceMs count.
function parseWindowsChildren(output, sinceMs) {
  if (!Number.isFinite(sinceMs)) throw new Error('Invalid sinceMs');
  const sinceUs = BigInt(Math.floor(sinceMs)) * 1000n;
  const children = [];
  for (const line of String(output).split(/\r?\n/)) {
    const match = DMTF_LINE.exec(line.trim());
    if (!match) continue;
    const createdUs = dmtfToUtcMicros(match.slice(2));
    if (createdUs !== null && createdUs >= sinceUs) children.push(Number(match[1]));
  }
  return children;
}

// Windows keeps an orphan's ParentProcessId after its parent exits, but taskkill /T cannot walk from a
// PID that no longer exists. The creation time guards against an unrelated process that reused the PID.
async function windowsChildren(pid, sinceMs) {
  const script = windowsChildrenScript(pid);
  if (!Number.isFinite(sinceMs)) throw new Error('Invalid sinceMs');
  const native = await require('./pc-audit-native.cjs').runNativeCommandAsync({
    cmd: 'harness_verify_children', pid: Number(pid), sinceMs: Math.floor(sinceMs),
  });
  if (native !== null) return native;
  const output = await execTool(windowsTool('WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], 45000);
  return parseWindowsChildren(output, sinceMs);
}

const EXIT_WAIT_MS = 3000;
const EXIT_POLL_MS = 50;
// The console host Windows starts for a command, and helpers draining work, outlive their parent.
// On a customer PC conhost.exe took up to 2.5 s, so only what is left after this long is a leak.
const LINGER_MS = 10000;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// ESRCH is the only proof a PID has ended: libuv reports it once the process has an exit code, even
// while Win32_Process still lists the dying object. EPERM and every other answer count as running.
function processRunning(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
}

// A monotonic clock: a wall-clock adjustment during the wait cannot stretch or shrink the deadline.
const monotonicMs = () => Number(process.hrtime.bigint() / 1000000n);

// Returns the PIDs still running after up to timeoutMs of short polls. Elapsed time only accumulates
// forward steps, and the poll count is capped, so even an injected clock that jumps back ends the wait.
async function waitForExit(pids, { running = processRunning, timeoutMs = EXIT_WAIT_MS, intervalMs = EXIT_POLL_MS,
  sleep = delay, now = monotonicMs } = {}) {
  const maxPolls = Math.max(1, Math.ceil(timeoutMs / Math.max(1, intervalMs)));
  let elapsed = 0;
  let polls = 0;
  let last = now();
  let pending = pids.filter(pid => running(pid));
  while (pending.length && elapsed < timeoutMs && polls < maxPolls) {
    await sleep(intervalMs);
    polls += 1;
    const current = now();
    elapsed += Number.isFinite(current - last) ? Math.max(0, current - last) : 0;
    last = current;
    pending = pending.filter(pid => running(pid));
  }
  return pending;
}

async function taskkillTree(pids, { run = execTool, wait = waitForExit, file, settleMs, pollMs } = {}) {
  if (!pids.length) return;
  try {
    await run(file ?? windowsTool('taskkill.exe'), ['/T', '/F', ...pids.flatMap(pid => ['/PID', String(pid)])]);
  } catch (error) {
    // An exit status (128: the process already ended) is checked by the next listing; a missing tool is not.
    if (typeof error.code !== 'number') throw error;
  }
  // taskkill /F returns once termination is requested, not once the processes have ended.
  if (wait === waitForExit && (settleMs !== undefined || pollMs !== undefined)) {
    await waitForExit(pids, {
      ...(settleMs !== undefined ? { timeoutMs: settleMs } : {}),
      ...(pollMs !== undefined ? { intervalMs: pollMs } : {}),
    });
  } else {
    await wait(pids);
  }
}

// A busy runner can still list a child that taskkill already ended. Give the listed children a short
// grace, list again (a child started after the kill is caught there), and count only PIDs that still run.
async function settleWindowsChildren(pid, sinceMs, listed, { list = windowsChildren, running = processRunning,
  wait = waitForExit } = {}) {
  await wait(listed, { running });
  return (await list(pid, sinceMs)).filter(child => running(child));
}

const WINDOWS_TOOLS = Object.freeze({ list: windowsChildren, kill: taskkillTree, settle: settleWindowsChildren });

// Win32_Process can keep listing a child that already exited. With the default tools, or an injected
// isAlive, only listed PIDs that are still running count, so an ended child is not reported as a leak.
// lingerMs is how long they may take to finish by themselves.
async function stopWindowsDescendants(pid, sinceMs, tools = WINDOWS_TOOLS, lingerMs = LINGER_MS) {
  const wait = tools.wait || delay;
  const checkAlive = typeof tools.isAlive === 'function' ? tools.isAlive : (tools === WINDOWS_TOOLS ? processRunning : null);
  const living = pids => (checkAlive ? pids.filter(child => checkAlive(child)) : pids);
  await tools.kill([pid]);
  let children = living(await tools.list(pid, sinceMs));
  if (!children.length) return false;
  // Same grace as the Unix path: a helper may still be draining work as its parent exits.
  // The native listing answers at once, so the real tools wait for the helpers themselves.
  if (tools === WINDOWS_TOOLS) await waitForExit(children, { timeoutMs: lingerMs });
  else await wait(250);
  children = living(await tools.list(pid, sinceMs));
  if (!children.length) return false;
  await tools.kill(children);
  let remaining = await tools.list(pid, sinceMs);
  if (remaining.length && tools.settle) remaining = await tools.settle(pid, sinceMs, remaining);
  if (remaining.length && (tools === WINDOWS_TOOLS || (!tools.settle && tools.wait))) {
    for (let attempt = 0; remaining.length && attempt < 3; attempt += 1) {
      await wait(250);
      await tools.kill(remaining);
      remaining = living(await tools.list(pid, sinceMs));
    }
  }
  if (remaining.length) throw new Error('Windows descendants survived cleanup: ' + remaining.join(', '));
  return true;
}

// The Windows job is scoped to this direct child. Keep the creation-time
// check for helpers launched in the short interval before assignment.
function trackWindowsJob(session, child, sinceMs) {
  if (!session || !child.pid) return null;
  const call = op => session.call({cmd: 'harness_verify_job', op, pid: child.pid, sinceMs});
  try {
    if (!call('attach')) return null;
  } catch (error) {
    if (session.required) throw error;
    return null;
  }
  const active = async timeoutMs =>
    (await waitForExit([child.pid], { running: () => call('active'), timeoutMs })).length > 0;
  return {
    close: () => call('close'),
    async stop(lingerMs) {
      if (!await active(lingerMs)) return false;
      if (!call('stop')) throw new Error('Could not stop verification job');
      if (await active(EXIT_WAIT_MS)) throw new Error('Verification job did not exit');
      return true;
    },
  };
}

function runCommand(command, options, signalRemainingGroup = WINDOWS ? null : process.kill,
  stopRemainingTree = WINDOWS ? stopWindowsDescendants : null) {
  const { phase, index, cwd, env, timeoutMs } = options;
  return new Promise(resolve => {
    const session = WINDOWS && !signalRemainingGroup && stopRemainingTree === stopWindowsDescendants
      ? require('./pc-audit-native.cjs').nativeSession() : null;
    const spawnedAt = Date.now() - 1000;
    const child = spawn(command.file, command.args, {
      cwd, env, shell: false, windowsHide: true, detached: !WINDOWS, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let job;
    try { job = trackWindowsJob(session, child, spawnedAt); }
    catch (err) { child.kill(); throw err; }
    const stop = () => job ? job.stop(0).catch(() => stopTree(child)) : stopTree(child);
    trackProcess(child, null, stop);
    const stdout = capture(child.stdout);
    const stderr = capture(child.stderr);
    let timedOut = false;
    let error = null;
    let leakedPipes = false;
    let leakedGroup = false;
    let drainTimer;
    let stopping;
    const closeOutput = () => {
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stopping = stop().then(async stopped => {
        // A descendant orphaned before taskkill reached it is no longer in the tree.
        if (stopRemainingTree && !signalRemainingGroup) {
          await stopRemainingTree(child.pid, spawnedAt, undefined, 0).catch(err => { error = err.message; });
        }
        return stopped;
      }).finally(closeOutput);
    }, timeoutMs);
    child.once('error', err => { error = err.message; });
    child.once('exit', () => {
      clearTimeout(timer);
      // Node has reaped the group leader. A surviving group now consists of descendants,
      // including ones that closed every pipe. ESRCH means the group finished normally.
      if (signalRemainingGroup && !timedOut) {
        stopping = stopLingeringGroup(child.pid, signalRemainingGroup).then(stopped => {
          leakedGroup = stopped;
          return stopped || null;
        }).catch(err => {
          error = err.message;
          return false;
        });
      } else if (stopRemainingTree && child.pid && !timedOut) {
        // Normal, failing and pipe-leaking exits all reclaim what the command left behind.
        stopping = (async () => {
          // One allowance for the whole command, however many ways its helpers are found.
          const lingerUntil = monotonicMs() + LINGER_MS;
          const left = () => Math.max(0, lingerUntil - monotonicMs());
          let stopped = false, failure = null;
          if (job) await job.stop(left()).then(value => { stopped = value; }, err => { failure = err; });
          if (job && !failure && !(await windowsChildren(child.pid, spawnedAt)).some(processRunning)) return stopped;
          // A job that could not be stopped still leaves its descendants to the birth-time sweep.
          stopped = await stopRemainingTree(child.pid, spawnedAt, undefined, left()) || stopped;
          if (failure) throw failure;
          return stopped;
        })().then(stopped => {
          leakedGroup = stopped;
          return stopped || null;
        }).catch(err => {
          error = err.message;
          return false;
        });
      }
      // A detached descendant can keep an inherited pipe open after its parent exits.
      drainTimer = setTimeout(() => { leakedPipes = true; closeOutput(); }, 1000);
    });
    child.once('close', async (code, signal) => {
      clearTimeout(timer);
      clearTimeout(drainTimer);
      const stoppedTree = stopping ? await stopping : null;
      try { job?.close(); } catch (err) { error = err.message; }
      resolve({
        phase, index, passed: code === 0 && !timedOut && !leakedGroup && !leakedPipes && !error,
        code, signal, timedOut, stoppedTree, leakedGroup, leakedPipes, error, stdout: stdout(), stderr: stderr(),
      });
    });
  });
}

module.exports = {
  installedCommand, isWithin, parseWindowsChildren, processRunning, runCommand, settleWindowsChildren, stageEnvironment,
  stopWindowsDescendants, taskkillTree, toolPath, waitForExit, windowsChildren, windowsChildrenScript,
};
