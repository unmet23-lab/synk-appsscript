#!/usr/bin/env node
'use strict';

// Read-only check of the index or every new object in a commit range.
// No hook, Git configuration, deletion, or upload. Optional lazy fetch writes
// only Git's object cache, using the repository's already configured remotes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');

const POLICY_PATH = 'tools/git-storage-policy.json';
const MAX_OUTPUT = 128 * 1024 * 1024;
const OID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const ZERO_OID = /^0+$/;
const BATCH_BYTES = 8 * 1024 * 1024;
const GIT_TIMEOUT = 120000;
// The whole-history walk runs only when a candidate already exceeds a size limit.
const HISTORY_TIMEOUT = 600000;
// Internal-only sources cannot be republished, even under a new filename.
// This prevents new exposure; historical copies require separate remediation.
const INTERNAL_PREFIXES = ['docs/_ops/NEXT/'];
const textPath = file => /\.(?:md|txt|html?)$/i.test(file);
const internalPath = file => INTERNAL_PREFIXES.some(prefix => file.toLowerCase().startsWith(prefix.toLowerCase()));
function privateSourceReason(file, bytes) {
  if (internalPath(file)) return 'internal-source-path';
  if (!textPath(file) || !bytes) return null;
  // Windows editors may save a marked document as UTF-16. Keep the marker
  // effective after that encoding-only change as well.
  const text = bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.subarray(2).toString('utf16le')
    : bytes[0] === 0xfe && bytes[1] === 0xff ? Buffer.from(bytes.subarray(2)).swap16().toString('utf16le')
    : bytes.toString('utf8');
  if (/^\s*<!--\s*synk:private\s*-->\s*$/m.test(text)
      || /이 문서나 연결한 내부 기록을 공개 저장소·외부 공유 링크에 게시하지 않는다\./.test(text)) return 'internal-source-declaration';
  return null;
}
const USAGE = `Git storage check (read only)
  node tools/git-storage-check.cjs --cached [--base <commit>] [--json]
  node tools/git-storage-check.cjs --base <commit> --head <commit> [--json]

The index mode honors GIT_INDEX_FILE. The range mode includes blobs added
and later deleted within the range. Existing unchanged blobs are grandfathered.
Objects in the base snapshot count as existing at once. The whole base history
is walked only when a remaining new blob would break a size limit.
The policy comes from the checked index/head, never an unstaged working copy.
Only for initial preparation before the policy is staged:
  node tools/git-storage-check.cjs --cached --bootstrap-policy
For a partial clone only, explicitly allow missing objects to be downloaded
from configured Git remotes into Git's object cache with --allow-lazy-fetch.
Without this option an incomplete object inspection fails.
Exit: 0 passed, 1 policy violation, 2 invalid arguments or incomplete inspection.
`;

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cached') options.cached = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--bootstrap-policy') options.bootstrapPolicy = true;
    else if (arg === '--allow-lazy-fetch') options.allowLazyFetch = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--base' || arg === '--head') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`${arg} needs a commit ref`);
      const key = arg.slice(2);
      if (options[key]) throw new Error(`${arg} was supplied twice`);
      options[key] = argv[++i];
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (options.help) return options;
  if (options.cached && options.head) throw new Error('--cached and --head cannot be combined');
  if (!options.cached && (!options.base || !options.head)) throw new Error('Use --cached or both --base and --head');
  if (options.bootstrapPolicy && !options.cached) throw new Error('--bootstrap-policy is only available in index mode');
  return options;
}

// Outside Git Bash, PATH finds Git for Windows' launcher (cmd\git.exe), which runs the real
// git.exe as its own child. A timeout ends only the launcher, and the real walk kept running
// without a parent and slowed the next checks (11-30). Call the git.exe in --exec-path instead.
// A lazy fetch may need the launcher's PATH for ssh, so it keeps the PATH lookup.
// The lookup runs in the repository like every other Git call. Only a git-core folder
// holds the real git.exe; GIT_EXEC_PATH may point elsewhere, even at the launcher's folder.
function gitExecutable(env, allowLazyFetch, cwd) {
  if (process.platform !== 'win32' || allowLazyFetch) return 'git';
  try {
    const raw = execFileSync('git', ['--exec-path'], {
      cwd, env, timeout: 30000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    }).toString('utf8').trim();
    if (!path.isAbsolute(raw)) return 'git';
    const dir = path.resolve(raw), real = path.join(dir, 'git.exe');
    if (path.basename(dir).toLowerCase() === 'git-core' && fs.existsSync(real)) return real;
  } catch { /* keep the PATH lookup */ }
  return 'git';
}

function gitReader(repo, env = process.env, allowLazyFetch = false) {
  // Preserve GIT_INDEX_FILE: this repository uses alternate indexes for scoped commits.
  const gitEnv = { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: allowLazyFetch ? '0' : '1' };
  const prefix = ['--no-pager', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'diff.autoRefreshIndex=false', '-c', 'diff.external='];
  const executable = gitExecutable(gitEnv, allowLazyFetch, repo);
  function git(args, input, timeout = GIT_TIMEOUT) {
    try {
      return execFileSync(executable, [...prefix, ...args], {
        cwd: repo, env: gitEnv, input, maxBuffer: MAX_OUTPUT, timeout,
        windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      // A killed command leaves stderr empty; name the timeout instead of a blank reason.
      const stderr = error.stderr ? error.stderr.toString('utf8').trim() : '';
      const detail = error.code === 'ETIMEDOUT' ? `timed out after ${timeout / 1000} s` : stderr || error.message;
      throw new Error(`Git inspection failed (${args[0]}): ${detail}`);
    }
  }
  git.sha256 = oid => new Promise((resolve, reject) => {
    if (!OID.test(oid)) return reject(new Error('Invalid blob object ID'));
    const hash = crypto.createHash('sha256');
    const child = spawn(executable, [...prefix, 'cat-file', 'blob', oid], {
      cwd: repo, env: gitEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Blob hashing timed out')); }, 120000);
    let stderr = '';
    child.stdout.on('data', chunk => hash.update(chunk));
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString('utf8')).slice(-4096); });
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.on('close', code => {
      clearTimeout(timeout);
      if (code !== 0) reject(new Error(`Cannot hash Git blob ${oid}: ${stderr.trim()}`));
      else resolve(hash.digest('hex'));
    });
  });
  return git;
}

function commit(git, ref) {
  const value = git(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).toString('utf8').trim();
  if (!OID.test(value)) throw new Error(`Invalid commit: ${ref}`);
  return value;
}

function exactPath(value) {
  return typeof value === 'string' && value.length > 0 && !/[\\\0*?\[\]{}]/.test(value)
    && !value.startsWith('/') && !/^[A-Za-z]:/.test(value)
    && value.split('/').every(part => part && part !== '.' && part !== '..');
}

// Marketing episode media (2026-12-03): new image and audio bytes in the episode folders under
// docs/마케팅 stay outside Git. The shared working copy keeps them and the Drive archive backs them up.
const MARKETING_MEDIA_GUIDE = '편 폴더의 새 그림과 소리는 Git에 넣지 않는다. 원본은 공용 작업본의 같은 자리에 두면 창고.py가 '
  + 'Google Drive 원본창고로 매일 백업하고, 워크트리에서 만든 파일은 `node tools/예약사본.js 넘기기 --실행`이 공용 작업본으로 옮긴다. '
  + '원고와 코드, 장부만 커밋하고, 이미 추적하던 파일을 다시 구웠다면 그 파일은 이번 커밋에서 뺀다(docs/_ops/github-storage/README.md).';

function validateMarketingMedia(rule, extension) {
  if (!rule || Array.isArray(rule) || typeof rule !== 'object'
    || Object.keys(rule).sort().join(',') !== 'allowedPathPrefixes,directory,extensions,folderPrefixes'
    || !exactPath(rule.directory)) throw new Error('Invalid marketingMedia rule');
  const list = (key, predicate) => {
    const items = rule[key];
    if (!Array.isArray(items) || items.some(item => typeof item !== 'string' || !predicate(item))
      || new Set(items).size !== items.length) throw new Error(`Invalid marketingMedia ${key}`);
  };
  list('folderPrefixes', item => item.length > 0 && !/[\\/\0*?\[\]{}]/.test(item) && item !== '.' && item !== '..');
  list('extensions', extension);
  // An allowance names a folder inside one episode, never a whole episode or the whole directory.
  const depth = rule.directory.split('/').length + 2;
  list('allowedPathPrefixes', item => item.endsWith('/') && exactPath(item.slice(0, -1))
    && item.startsWith(`${rule.directory}/`) && item.slice(0, -1).split('/').length >= depth);
}

// Blocks by lower case so a renamed extension or folder cannot slip through; allowances match exactly.
function marketingMediaPath(name, rule) {
  const exact = name.normalize('NFC'), lower = exact.toLowerCase();
  const root = `${rule.directory.normalize('NFC').toLowerCase()}/`;
  if (!lower.startsWith(root)) return false;
  const rest = lower.slice(root.length), slash = rest.indexOf('/');
  if (slash <= 0) return false;
  const folder = rest.slice(0, slash);
  return rule.folderPrefixes.some(prefix => folder.startsWith(prefix.normalize('NFC').toLowerCase()))
    && rule.extensions.some(ext => lower.endsWith(ext))
    && !rule.allowedPathPrefixes.some(prefix => exact.startsWith(prefix.normalize('NFC')));
}

function validatePolicy(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Policy must be an object');
  const keys = ['version', 'maxBlobBytes', 'maxTotalBytes', 'generatedImageDirectories', 'generatedImageExtensions',
    'excludedBinaryExtensions', 'derivedImageRules', 'generatedImageExceptions', 'exceptions'];
  // marketingMedia arrived on 2026-12-03. A policy committed before it (an older range head, or the
  // HEAD GitHub백업 reads) stays readable and simply has no episode rule; a present rule is strict.
  const optional = ['marketingMedia'];
  if (Object.keys(value).some(key => !keys.includes(key) && !optional.includes(key)) || keys.some(key => !(key in value))) {
    throw new Error('Policy fields are missing or unrecognized');
  }
  if (value.version !== 1) throw new Error('Unsupported storage policy version');
  for (const key of ['maxBlobBytes', 'maxTotalBytes']) {
    if (!Number.isSafeInteger(value[key]) || value[key] < 1) throw new Error(`${key} must be a positive integer`);
  }
  const strings = (key, predicate) => {
    const list = value[key];
    if (!Array.isArray(list) || list.some(item => typeof item !== 'string' || !predicate(item))
      || new Set(list).size !== list.length) throw new Error(`Invalid ${key}`);
  };
  strings('generatedImageDirectories', item => /^[a-z][a-z0-9-]*$/.test(item));
  const extension = item => /^\.[a-z0-9]+(?:\.[a-z0-9]+)*$/.test(item);
  strings('generatedImageExtensions', extension);
  strings('excludedBinaryExtensions', extension);
  strings('generatedImageExceptions', exactPath);
  if ('marketingMedia' in value) validateMarketingMedia(value.marketingMedia, extension);
  if (!Array.isArray(value.derivedImageRules)) throw new Error('Invalid derivedImageRules');
  const ruleDirectories = new Set();
  for (const rule of value.derivedImageRules) {
    if (!rule || Array.isArray(rule) || typeof rule !== 'object'
      || Object.keys(rule).sort().join(',') !== 'directory,preservedPrefixes,preservedTerms,suffixes'
      || !exactPath(rule.directory) || ruleDirectories.has(rule.directory)) throw new Error('Invalid derived image directory rule');
    ruleDirectories.add(rule.directory);
    for (const key of ['suffixes', 'preservedPrefixes', 'preservedTerms']) {
      if (!Array.isArray(rule[key]) || rule[key].some(item => !exactPath(item) || item.includes('/'))
        || new Set(rule[key]).size !== rule[key].length) throw new Error(`Invalid derived image ${key}`);
    }
    if (!rule.suffixes.length || rule.suffixes.some(suffix => !/^_[A-Za-z0-9]+\.png$/.test(suffix))) {
      throw new Error('Derived image suffixes must name exact PNG output suffixes');
    }
  }
  if (!Array.isArray(value.exceptions)) throw new Error('Invalid exceptions list');
  const seen = new Set();
  for (const entry of value.exceptions) {
    if (!entry || Array.isArray(entry) || typeof entry !== 'object'
      || Object.keys(entry).sort().join(',') !== 'path,reason,sha256'
      || !exactPath(entry.path) || !/^[0-9a-f]{64}$/.test(entry.sha256)
      || typeof entry.reason !== 'string' || entry.reason.trim().length < 5) {
      throw new Error('Each exception needs an exact path, lowercase SHA-256, and a preservation reason');
    }
    const key = `${entry.path}\0${entry.sha256}`;
    if (seen.has(key)) throw new Error('Duplicate exact asset exception');
    seen.add(key);
  }
  return value;
}

function readPolicy(git, options, head) {
  const rows = (options.cached
    ? git(['ls-files', '--stage', '-z', '--', POLICY_PATH])
    : git(['ls-tree', '-z', head, '--', POLICY_PATH])).toString('utf8').split('\0').filter(Boolean);
  if (rows.length > 1) throw new Error('Policy has an unresolved merge');
  let data, source;
  if (rows.length) {
    const meta = rows[0].split('\t')[0].split(' ');
    const mode = meta[0], oid = options.cached ? meta[1] : meta[2];
    if (!['100644', '100755'].includes(mode) || !OID.test(oid) || (options.cached && meta[2] !== '0')) {
      throw new Error('Policy must be a regular, resolved Git file');
    }
    const size = Number(git(['cat-file', '-s', oid]).toString('utf8').trim());
    if (!Number.isSafeInteger(size) || size > 1024 * 1024) throw new Error('Policy exceeds 1 MiB');
    data = git(['cat-file', 'blob', oid]).toString('utf8');
    source = options.cached ? `index:${POLICY_PATH}` : `${head}:${POLICY_PATH}`;
  } else if (options.cached && options.bootstrapPolicy) {
    data = fs.readFileSync(path.join(__dirname, 'git-storage-policy.json'), 'utf8');
    source = 'bootstrap:tool-local-policy';
  } else throw new Error(`Checked ${options.cached ? 'index' : 'head'} has no ${POLICY_PATH}; stage/commit it before checking`);
  let policy;
  try { policy = JSON.parse(data); } catch { throw new Error(`Invalid policy JSON in ${source}`); }
  return { policy: validatePolicy(policy), source };
}

function parseChanges(buffer) {
  const fields = buffer.toString('utf8').split('\0');
  const records = new Map();
  for (let i = 0; i < fields.length; i++) {
    const header = fields[i].trim();
    if (!header) continue;
    const match = /^:([0-7]{6}) ([0-7]{6}) ([0-9a-f]+) ([0-9a-f]+) ([ACDMRTUXB])\d*$/.exec(header);
    if (!match || i + 1 >= fields.length) throw new Error('Malformed raw Git diff');
    const name = fields[++i];
    if (!name || !OID.test(match[3]) || !OID.test(match[4])) throw new Error('Malformed Git path/object record');
    if (match[5] === 'U') throw new Error(`Unmerged index entry: ${name}`);
    if (match[5] === 'R' || match[5] === 'C') throw new Error('Unexpected rename detection in raw diff');
    if (ZERO_OID.test(match[4]) || match[2] === '160000') continue;
    const row = { path: name, oid: match[4], mode: match[2] };
    records.set(`${name}\0${row.oid}`, row);
  }
  return [...records.values()];
}

// One read of the base snapshot: the blob bound to each changed path, and every
// object ID in the snapshot. Reads trees only, so a partial clone fetches nothing.
function baseSnapshot(git, base, wanted) {
  const bindings = new Map(), ids = new Set();
  if (!base) return { bindings, ids };
  for (const row of git(['ls-tree', '-r', '-t', '-z', base]).toString('utf8').split('\0')) {
    if (!row) continue;
    const tab = row.indexOf('\t'), name = row.slice(tab + 1);
    const meta = row.slice(0, tab).split(' ');
    if (tab < 0 || !OID.test(meta[2] || '')) throw new Error('Invalid ls-tree output');
    // A gitlink names a commit of another repository, which rev-list never walks.
    if (meta[1] === 'blob' || meta[1] === 'tree') ids.add(meta[2]);
    if (meta[1] === 'blob' && wanted.has(name)) bindings.set(name, meta[2]);
  }
  return { bindings, ids };
}

// In a partial clone (CI) every object this check reads and does not have costs its own round trip. A merge with
// 577 new files ran past the Git timeout that way (2026-12-26). Fetch them together first. When that is not
// possible, the steps below still fetch or report whatever is missing.
function fetchMissing(git, openOffline, revision, oids) {
  try {
    // --filter writes the remote it names into the config, so ask only the remote this clone already gets blobs from.
    if (git(['config', '--type=bool', '--get', 'remote.origin.promisor']).toString('utf8').trim() !== 'true') return;
    const missing = new Set(git(['rev-list', '--objects', '--no-object-names', '--missing=print', revision]).toString('utf8')
      .split('\n').filter(line => line.startsWith('?')).map(line => line.slice(1)));
    // A moved file keeps its blob, which the walk above skips because the base has it.
    if (oids.length) {
      const offline = openOffline();
      for (const line of offline(['cat-file', '--batch-check'], Buffer.from(oids.join('\n') + '\n')).toString('utf8').split('\n')) {
        if (line.endsWith(' missing')) missing.add(line.slice(0, -' missing'.length));
      }
    }
    if (missing.size) git(['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', '--no-tags', '--no-write-fetch-head', '--no-auto-maintenance',
      '--recurse-submodules=no', '--filter=blob:none', '--stdin', 'origin'], Buffer.from([...missing].join('\n') + '\n'));
  } catch { /* same as not possible */ }
}

function objectIds(git, revision) {
  const values = git(['rev-list', '--objects', '--no-object-names', revision]).toString('utf8').split('\n').filter(Boolean);
  if (values.some(oid => !OID.test(oid))) throw new Error('Invalid rev-list object output');
  return new Set(values);
}

// Objects already reachable from the base. A partial clone (CI checks out blob:none) would otherwise
// lazily download every historical blob and hit the Git timeout; --missing=print lists them as ?<oid>.
function knownIds(git, revision) {
  const values = git(['rev-list', '--objects', '--no-object-names', '--missing=print', revision], undefined, HISTORY_TIMEOUT).toString('utf8')
    .split('\n').filter(Boolean).map(line => line.startsWith('?') ? line.slice(1) : line);
  if (values.some(oid => !OID.test(oid))) throw new Error('Invalid rev-list object output');
  return new Set(values);
}

function objectInfo(git, ids) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const output = git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], Buffer.from(unique.join('\n') + '\n'));
  const rows = output.toString('utf8').trimEnd().split('\n');
  if (rows.length !== unique.length) throw new Error('Incomplete Git object inspection');
  const result = new Map();
  for (let i = 0; i < rows.length; i++) {
    const match = /^([0-9a-f]+) (blob|tree|commit|tag) (\d+)$/.exec(rows[i]);
    if (!match || match[1] !== unique[i]) throw new Error(`Missing or invalid Git object: ${unique[i]}`);
    const bytes = Number(match[3]);
    if (!Number.isSafeInteger(bytes)) throw new Error('Invalid Git object size');
    result.set(match[1], { type: match[2], bytes });
  }
  return result;
}

// Keep only the declaration result per object. Different aliases still undergo
// their own path and exception checks. Large texts retain the original limit.
function textDeclarations(git, changes, info) {
  const samples = new Map(), reasons = new Map();
  for (const row of changes) {
    if (textPath(row.path) && (!samples.has(row.oid) || !internalPath(row.path))) samples.set(row.oid, row.path);
  }
  let group = [], total = 0;
  function inspect(oid, data) {
    reasons.set(oid, privateSourceReason(samples.get(oid), data));
  }
  function flush() {
    if (!group.length) return;
    if (group.length === 1) {
      inspect(group[0], git(['cat-file', 'blob', group[0]]));
    } else {
      const output = git(['cat-file', '--batch'], Buffer.from(group.join('\n') + '\n'));
      let offset = 0;
      for (const oid of group) {
        const size = info.get(oid).bytes, end = output.indexOf(10, offset);
        if (end < 0 || output.toString('ascii', offset, end) !== oid + ' blob ' + size
          || output[end + 1 + size] !== 10) throw new Error('Invalid Git blob batch response: ' + oid);
        inspect(oid, output.subarray(end + 1, end + 1 + size));
        offset = end + 2 + size;
      }
      if (offset !== output.length) throw new Error('Unexpected trailing Git blob batch data');
    }
    group = []; total = 0;
  }
  for (const oid of samples.keys()) {
    const item = info.get(oid);
    if (item?.type !== 'blob') throw new Error('Changed file has no readable blob: ' + samples.get(oid));
    const framedSize = item.bytes + 128;
    if (total + framedSize > BATCH_BYTES) flush();
    group.push(oid); total += framedSize;
    if (total >= BATCH_BYTES) flush();
  }
  flush();
  return reasons;
}

function generatedKind(name, policy) {
  const lower = name.toLowerCase();
  const directories = lower.split('/').slice(0, -1);
  if (directories.some(part => policy.generatedImageDirectories.includes(part))
    && policy.generatedImageExtensions.some(ext => lower.endsWith(ext))
    && !policy.generatedImageExceptions.includes(name)) return 'qa-image';
  const directory = path.posix.dirname(lower), filename = path.posix.basename(lower);
  for (const rule of policy.derivedImageRules) {
    if (directory !== rule.directory.toLowerCase()) continue;
    const preserved = rule.preservedPrefixes.some(prefix => filename.startsWith(prefix.toLowerCase()))
      || rule.preservedTerms.some(term => filename.includes(term.toLowerCase()));
    if (!preserved && rule.suffixes.some(suffix => filename.endsWith(suffix.toLowerCase()))) return 'derived-image';
  }
  if (policy.marketingMedia && marketingMediaPath(name, policy.marketingMedia)) return 'marketing-media';
  if (policy.excludedBinaryExtensions.some(ext => lower.endsWith(ext))) return 'excluded-binary';
  return null;
}

async function checkRepository(options, repo = process.cwd(), env = process.env) {
  const git = gitReader(repo, env, options.allowLazyFetch);
  git(['rev-parse', '--git-dir']);
  let base, head = null;
  if (options.cached && !options.base) {
    const resolved = git(['rev-parse', '--revs-only', 'HEAD']).toString('utf8').trim();
    if (resolved) base = commit(git, 'HEAD');
    else {
      const headRef = git(['symbolic-ref', '-q', 'HEAD']).toString('utf8').trim();
      const refs = git(['for-each-ref', '--format=%(refname)', headRef]).toString('utf8').trim();
      if (refs) throw new Error('HEAD refers to an unreadable commit');
      base = null;
    }
  } else base = commit(git, options.base);
  if (!options.cached) head = commit(git, options.head);
  const { policy, source } = readPolicy(git, options, head);
  const raw = options.cached
    ? git(['diff', '--cached', '--raw', '--no-abbrev', '--no-renames', '--no-ext-diff', '-z', ...(base ? [base] : []), '--'])
    : git(['log', '--format=', '--raw', '--no-abbrev', '--no-renames', '--no-ext-diff', '-z', '-m', `${base}..${head}`, '--']);
  const allChanges = parseChanges(raw);
  const snapshot = baseSnapshot(git, base, new Set(allChanges.map(row => row.path)));
  const changes = allChanges.filter(row => snapshot.bindings.get(row.path) !== row.oid);
  if (options.allowLazyFetch && !options.cached) fetchMissing(git, () => gitReader(repo, env), `${base}..${head}`, changes.map(row => row.oid));
  // Candidates are objects the base snapshot lacks. Divergent histories can list
  // the same blob in the range and the base; keep all changed paths for alias checks.
  let newIds = new Set((options.cached ? changes.map(row => row.oid) : [...objectIds(git, `${base}..${head}`)])
    .filter(oid => !snapshot.ids.has(oid)));
  const info = objectInfo(git, [...newIds, ...changes.map(row => row.oid)]);
  const blobBytes = ids => [...ids].filter(oid => info.get(oid).type === 'blob').map(oid => [oid, info.get(oid).bytes]);
  // A candidate may still be an older base blob, such as a reverted file. Walking the
  // whole base history took over 120 s on a busy PC (11-30), so it runs only when a
  // candidate could break a size limit. Removing known blobs can only lower the
  // counts, so below the limits the verdict is the same without the walk.
  const candidateBlobs = blobBytes(newIds);
  const historyNeeded = Boolean(base) && (options.fullHistory
    || candidateBlobs.some(([, bytes]) => bytes > policy.maxBlobBytes)
    || candidateBlobs.reduce((sum, [, bytes]) => sum + bytes, 0) > policy.maxTotalBytes);
  if (historyNeeded) {
    const known = knownIds(git, base);
    newIds = new Set([...newIds].filter(oid => !known.has(oid)));
  }
  const newBlobs = new Map(blobBytes(newIds));
  const exceptions = new Map();
  for (const entry of policy.exceptions) {
    if (!exceptions.has(entry.path)) exceptions.set(entry.path, new Set());
    exceptions.get(entry.path).add(entry.sha256);
  }
  const hashes = new Map(), pathsByOid = new Map(), exemptPaths = new Set(), violations = [];
  const declarations = textDeclarations(git, changes, info);
  for (const row of changes) {
    const item = info.get(row.oid);
    if (!item || item.type !== 'blob') throw new Error(`Changed file has no readable blob: ${row.path}`);
    if (!pathsByOid.has(row.oid)) pathsByOid.set(row.oid, []);
    pathsByOid.get(row.oid).push(row);
    // A historical large blob copied to a new path is not a new storage blob,
    // but is a new publication. Do not skip its content on the storage limit.
    // cat-file fails closed if the inspection exceeds MAX_OUTPUT.
    const privateReason = internalPath(row.path) ? 'internal-source-path' : textPath(row.path) && declarations.get(row.oid);
    if (privateReason) violations.push({ code: privateReason, path: row.path, oid: row.oid, bytes: item.bytes,
      message: 'Internal-only source must stay outside public Git history. Preserve it in private storage.' });
    if (exceptions.has(row.path)) {
      if (!hashes.has(row.oid)) hashes.set(row.oid, await git.sha256(row.oid));
      if (exceptions.get(row.path).has(hashes.get(row.oid))) {
        exemptPaths.add(`${row.path}\0${row.oid}`);
        continue;
      }
    }
    const kind = generatedKind(row.path, policy);
    // Episode media blocks new bytes only. Bytes the base snapshot already stores, such as a renamed
    // episode folder, add nothing; the snapshot (not the optional history walk) decides, so the verdict
    // stays the same with or without the walk.
    if (kind === 'marketing-media' && snapshot.ids.has(row.oid)) { /* existing bytes at a new path */ }
    else if (kind) violations.push({ code: kind, path: row.path, oid: row.oid, bytes: item.bytes,
      message: kind === 'marketing-media' ? MARKETING_MEDIA_GUIDE
        : 'Keep generated media in verified external storage; commit its source and recovery manifest, or a precise approved-original exception.' });
    if (newBlobs.has(row.oid) && item.bytes > policy.maxBlobBytes) {
      violations.push({ code: 'blob-bytes', path: row.path, oid: row.oid, bytes: item.bytes, limit: policy.maxBlobBytes,
        message: 'New Git blob exceeds the individual byte limit.' });
    }
  }
  const counted = new Map(), exemptOids = new Set();
  for (const [oid, bytes] of newBlobs) {
    const rows = pathsByOid.get(oid);
    if (!rows?.length) throw new Error(`New Git blob has no inspected path: ${oid}`);
    if (rows.every(row => exemptPaths.has(`${row.path}\0${oid}`))) exemptOids.add(oid);
    else counted.set(oid, bytes);
  }
  const newBytes = [...newBlobs.values()].reduce((sum, bytes) => sum + bytes, 0);
  const countedBytes = [...counted.values()].reduce((sum, bytes) => sum + bytes, 0);
  if (countedBytes > policy.maxTotalBytes) violations.push({ code: 'total-bytes', bytes: countedBytes, limit: policy.maxTotalBytes,
    message: 'Distinct new, non-exempt Git blobs exceed the total byte limit.' });
  return { ok: violations.length === 0, mode: options.cached ? 'index' : 'range', base, head,
    policySource: source, changesChecked: changes.length, newBlobs: newBlobs.size, newBytes,
    countedBytes, exemptBlobs: exemptOids.size, baseHistoryChecked: historyNeeded,
    allowLazyFetch: Boolean(options.allowLazyFetch), violations,
    warnings: [
      ...(source.startsWith('bootstrap:') ? ['Bootstrap policy only: stage the policy and rerun without --bootstrap-policy before commit/push.'] : []),
      ...(options.allowLazyFetch ? ['Lazy fetch enabled explicitly: missing objects may be downloaded from configured Git remotes into Git object cache.'] : []),
    ] };
}

async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
    if (options.help) { process.stdout.write(USAGE); return 0; }
    const result = await checkRepository(options);
    if (options.json) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    else {
      process.stdout.write(`[git-storage] ${result.ok ? 'PASS' : 'FAIL'}: ${result.changesChecked} changed path/blob pairs, ${result.newBlobs} new blobs, ${result.countedBytes} counted bytes\n`);
      process.stdout.write(`Policy: ${result.policySource}\n`);
      for (const warning of result.warnings) process.stdout.write(`Warning: ${warning}\n`);
      for (const row of result.violations) process.stdout.write(`  ${row.code}: ${row.path || '(all new blobs)'} (${row.bytes} bytes${row.limit ? `; limit ${row.limit}` : ''})\n`);
      for (const message of new Set(result.violations.map(row => row.message))) process.stdout.write(`  -> ${message}\n`);
    }
    return result.ok ? 0 : 1;
  } catch (error) {
    if (options?.json) process.stdout.write(JSON.stringify({ ok: false, error: error.message }) + '\n');
    else process.stderr.write(`[git-storage] ERROR: ${error.message}\n`);
    return 2;
  }
}

if (require.main === module) main().then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 2; });
module.exports = { checkRepository, generatedKind, gitExecutable, main, parseArgs, validatePolicy, privateSourceReason, MARKETING_MEDIA_GUIDE };
