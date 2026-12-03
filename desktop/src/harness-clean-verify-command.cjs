'use strict';

const fs = require('node:fs');
const path = require('node:path');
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

function runCommand(command, options, signalRemainingGroup = WINDOWS ? null : process.kill) {
  const { phase, index, cwd, env, timeoutMs } = options;
  return new Promise(resolve => {
    const child = spawn(command.file, command.args, {
      cwd, env, shell: false, windowsHide: true, detached: !WINDOWS, stdio: ['ignore', 'pipe', 'pipe'],
    });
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
      stopping = stopTree(child).finally(closeOutput);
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
      }
      // A detached descendant can keep an inherited pipe open after its parent exits.
      drainTimer = setTimeout(() => { leakedPipes = true; closeOutput(); }, 1000);
    });
    child.once('close', async (code, signal) => {
      clearTimeout(timer);
      clearTimeout(drainTimer);
      const stoppedTree = stopping ? await stopping : null;
      resolve({
        phase, index, passed: code === 0 && !timedOut && !leakedGroup && !leakedPipes && !error,
        code, signal, timedOut, stoppedTree, leakedGroup, leakedPipes, error, stdout: stdout(), stderr: stderr(),
      });
    });
  });
}

module.exports = { installedCommand, isWithin, runCommand, stageEnvironment, toolPath };
