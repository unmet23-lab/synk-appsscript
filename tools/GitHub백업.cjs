#!/usr/bin/env node
'use strict';
// Existing commits only. Never commits working files, moves a branch, or uses force.
// Private origins receive immutable refs outside heads/tags; public origins are read-only.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { textPolicy, MAX_TEXT_BYTES } = require('./이어하기꾸러미.js');
const { generatedKind, validatePolicy } = require('./git-storage-check.cjs');
const OID = /^[0-9a-f]{40}$/;
const { remoteIdentity, localRepositoryIdentity, parseRefs, replaceFile, atomicJson, acquireLock, abandonedLock, githubRetry, PREFIX } = require('./lib/backup-primitives.cjs');
const MAX_TOTAL = 50 * 1024 * 1024;
const reviewedLiterals = require('./github-backup-reviewed-literals.json').entries;
const SECRET_SIGNATURE = /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|\b(?:gh[pousr]_|github_pat_|xox[baprs]-|sk-(?:proj-)?)\w[\w-]{18,}|\beyJ[\w-]{12,}\.[\w-]{12,}\.[\w-]{12,}/;
let approvedPolicy;
function storagePolicy() {
  if (!approvedPolicy) approvedPolicy = validatePolicy(JSON.parse(reader(path.resolve(__dirname, '..'))(
    ['show', 'HEAD:tools/git-storage-policy.json']).toString('utf8')));
  return approvedPolicy;
}

function templateOnly(file, data) {
  if (/(?:^|\/)\.env\.(?:example|sample|template)$/i.test(file)) {
    const lines = data.toString('utf8').split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
    return lines.every(line => /^[A-Za-z_][A-Za-z0-9_]*=(?:|true|false|0|1|["']{2})$/.test(line));
  }
  if (/(?:^|\/)동봉\.json$/.test(file)) {
    try {
      const parsed = JSON.parse(data);
      return parsed && !Array.isArray(parsed) && Object.entries(parsed).every(([key, value]) =>
        /^[^\\\0:]+\.(?:m?js|cjs|ts)$/.test(key) && typeof value === 'string' &&
        !value.includes('..') && /^[^\\\0:@]+\.(?:m?js|cjs|ts)$/.test(value));
    } catch (_) { return false; }
  }
  return false;
}
function codeContentReason(file, data) {
  // Binary asset metadata can contain plaintext provider keys too.
  if (SECRET_SIGNATURE.test(data.toString('utf8'))) return 'secret-signature';
  const pathReason = textPolicy(file, Buffer.alloc(0));
  if (pathReason === 'credential-path') return SECRET_SIGNATURE.test(data.toString('utf8'))
    ? 'secret-signature' : templateOnly(file, data) ? null : pathReason;
  let normalized;
  try { normalized = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch (_) {}
  if (/\.(?:png|jpe?g|webp|gif|ico|bmp|woff2?|ttf|otf|mp3|wav|ogg|wasm)$/i.test(file) ||
      normalized === undefined || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(normalized)) {
    const ext = path.posix.extname(file).toLowerCase();
    const starts = hex => data.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
    const valid = (ext === '.png' && starts('89504e470d0a1a0a')) ||
      (['.jpg', '.jpeg'].includes(ext) && starts('ffd8ff')) ||
      (ext === '.webp' && data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP') ||
      (ext === '.gif' && /^GIF8[79]a/.test(data.subarray(0, 6).toString())) ||
      (ext === '.ico' && starts('00000100')) || (ext === '.bmp' && starts('424d')) ||
      (ext === '.woff' && starts('774f4646')) || (ext === '.woff2' && starts('774f4632')) ||
      (ext === '.ttf' && starts('00010000')) || (ext === '.otf' && starts('4f54544f')) ||
      (ext === '.mp3' && (starts('494433') || (data[0] === 255 && (data[1] & 224) === 224))) ||
      (ext === '.wav' && data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WAVE') ||
      (ext === '.ogg' && starts('4f676753')) || (ext === '.wasm' && starts('0061736d01000000'));
    if (valid) return null;
    return 'unrecognized-binary';
  }
  // Git allows source SVG/data URIs and runtime bundles. Inspect secrets before
  // applying any literal exceptions; OneDrive's embedded-media ban does not apply.
  normalized = normalized.replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/\\\//g, '/');
  if (SECRET_SIGNATURE.test(normalized)) return 'secret-signature';
  const literals = [...normalized.matchAll(/(?<![\w"'`])(["']?)(?:[A-Za-z_$][\w$-]*)?(?:password|passwd|api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|private[_-]?key|authorization)\1\s*[:=]\s*(["'])((?:\\.|(?!\2)[^\r\n])+)\2/gi)]
    .map(m => ({ value: m[3], end: m.index + m[0].length }));
  if (/\.(?:ya?ml|ini|conf|cfg|service|timer)$/i.test(file)) literals.push(...[...normalized.matchAll(/^\s*(?:password|passwd|api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token)\s*[:=]\s*([^\s#"'{}\[\],]+)/gmi)]
    .map(m => ({ value: m[1], end: m.index + m[0].length })));
  for (const { value, end } of literals) {
    if (/^(?:\$\{|<|process\.env\.|env\.|your[_ -]|example|placeholder|dummy|test[_-]|change[_-]?me|\*{3})/i.test(value)) continue;
    const tail = normalized.slice(end);
    if (/^Bearer\s*$/i.test(value) && /^(?:\s*\+\s*[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*|\.concat\(\s*[A-Za-z_$][\w$]*\s*\))\s*(?:[,;}\]\r\n]|$)/.test(tail)) continue;
    const digest = crypto.createHash('sha256').update(value).digest('hex');
    if (reviewedLiterals.some(row => row.path === file && row.sha256 === digest)) continue;
    return 'secret-literal';
  }
  return null;
}

// 저장소를 훑으며 다시 묻는 시간은 한 회차에 모두 합쳐 6분까지다. 예약은 24분에 끊기고 평소 회차는 2분에서 6분이 든다.
const askGitHub = githubRetry(360000);
function run(file, args, options = {}) {
  // 창을 많이 띄운 날에는 멀쩡한 git 명령도 2분을 넘긴다. 하나만 넘겨도 그 저장소 점검이 통째로 실패로 적힌다(12-25).
  const settings = { windowsHide: true, timeout: file === 'git' ? 300000 : 120000,
    maxBuffer: 128 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], ...options };
  const call = () => execFileSync(file, args, settings);
  try {
    // 올리는 곳은 확인한 주소로, 백업 ref는 커밋 번호로 못 박혀 있어 push를 다시 해도 같다.
    return file === 'gh' || args.includes('ls-remote') || args.includes('push') ? askGitHub(call, settings.timeout) : call();
  } catch (_) {
    // Provider stderr may include credentials/URLs. Keep a fixed diagnostic code.
    const error = new Error(file === 'git' ? 'GIT_COMMAND_FAILED' : 'GITHUB_API_FAILED');
    error.code = error.message;
    throw error;
  }
}
// 영수증에는 고정 코드만 적는다. gh가 종료값 0으로 엉뚱한 글을 내면 JSON 해석 오류의 문구에 그 글 앞부분이 들어 있다(12-26).
const fixedCode = (error, fallback) => /^[A-Z][A-Z0-9_]{2,80}$/.test(error.message) ? error.message : fallback;
function reader(repo) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' };
  return (args, input) => run('git', ['--no-pager', '--no-optional-locks', '-c', 'core.quotepath=false',
    '-c', 'diff.autoRefreshIndex=false', '-C', repo, ...args], { env, input });
}
function revisionInput(heads, known) { return Buffer.from([...heads, ...known.map(sha => '^' + sha)].join('\n') + '\n'); }
function knownCommits(git, refs) {
  const ids = [...new Set(refs.map(row => row.sha))];
  if (!ids.length) return [];
  const results = git(['cat-file', '--batch-check=%(objectname) %(objecttype)'], Buffer.from(ids.join('\n') + '\n'))
    .toString('utf8').trim().split('\n');
  return results.filter(row => row.endsWith(' commit')).map(row => row.split(' ')[0]);
}
function inspectNewObjects(git, sha, known, policy = storagePolicy()) {
  if (!OID.test(sha)) throw new Error('INVALID_COMMIT');
  const listed = git(['rev-list', '--objects', '--stdin'], revisionInput([sha], known)).toString('utf8').split('\n').filter(Boolean);
  const rows = listed.map(line => { const split = line.indexOf(' '); return {
    oid: split < 0 ? line : line.slice(0, split), file: split < 0 ? null : line.slice(split + 1),
  }; });
  if (!rows.length) return { ok: true, newBlobs: 0, bytes: 0, violations: [] };
  const metadata = git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'],
    Buffer.from(rows.map(row => row.oid).join('\n') + '\n')).toString('utf8').trim().split('\n');
  const violations = [], blobs = [], pending = [];
  const cache = git.backupInspectionCache || (git.backupInspectionCache = new Map());
  for (let i = 0; i < metadata.length; i++) {
    const [oid, type, size] = metadata[i].split(' '), bytes = Number(size), file = rows[i].file;
    if (type === 'missing' || !OID.test(oid)) throw new Error('GIT_OBJECT_MISSING');
    if (type !== 'blob') continue;
    if (!file) { violations.push({ code: 'unknown-blob-path', oid }); continue; }
    blobs.push({ oid, file, bytes });
    if (bytes > Math.min(policy.maxBlobBytes, MAX_TEXT_BYTES)) { violations.push({ code: 'over-10MiB', path: file, bytes }); continue; }
    const kind = generatedKind(file, policy);
    if (kind) { violations.push({ code: kind, path: file, bytes }); continue; }
    const cacheKey = oid + ':' + file;
    if (cache.has(cacheKey)) {
      const reason = cache.get(cacheKey);
      if (reason) violations.push({ code: reason, path: file, bytes });
    } else pending.push({ oid, file, bytes, cacheKey });
  }
  const bytes = blobs.reduce((n, row) => n + row.bytes, 0);
  if (bytes > Math.min(policy.maxTotalBytes, MAX_TOTAL)) violations.push({ code: 'over-50MiB', bytes });
  // Already rejected payloads are never uploaded. Avoid reading large media or
  // running one Git process for every small source file in an old local branch.
  if (!violations.length && pending.length) {
    const body = git(['cat-file', '--batch'], Buffer.from(pending.map(row => row.oid).join('\n') + '\n'));
    let offset = 0;
    for (const row of pending) {
      const end = body.indexOf(10, offset);
      const header = body.subarray(offset, end).toString('ascii');
      if (end < offset || header !== `${row.oid} blob ${row.bytes}`) throw new Error('GIT_BLOB_BATCH_INVALID');
      offset = end + 1;
      const data = body.subarray(offset, offset + row.bytes);
      if (data.length !== row.bytes || body[offset + row.bytes] !== 10) throw new Error('GIT_BLOB_BATCH_TRUNCATED');
      offset += row.bytes + 1;
      const reason = codeContentReason(row.file, data);
      cache.set(row.cacheKey, reason);
      if (reason) violations.push({ code: reason, path: row.file, bytes: row.bytes });
    }
    if (offset !== body.length) throw new Error('GIT_BLOB_BATCH_TRAILING');
  }
  return { ok: violations.length === 0, newBlobs: blobs.length, bytes, violations };
}
function inspectRepository(repo, { apply = false, github = null, git = reader(repo), onProgress = () => {}, onRemote = () => {} } = {}) {
  const result = { name: path.basename(repo), path: repo, status: 'checking', checkedAt: new Date().toISOString(), refs: [] };
  const localIdentity = localRepositoryIdentity(git);
  // 확인한 주소를 그대로 들고 묻고 올린다. origin이라는 이름으로 부르면, 다시 하려고 기다리는 사이 다른 작업이 주소를 바꿨을 때
  // 확인하지 않은 저장소에 비공개 커밋이 올라간다(12-25).
  const [origin, pushTo] = localIdentity ? [] : [[], ['--push']].map(flag => git(['remote', 'get-url', ...flag, 'origin']).toString('utf8').trim());
  const identity = localIdentity || remoteIdentity(origin);
  if (!identity || (!localIdentity && remoteIdentity(pushTo)?.toLowerCase() !== identity.toLowerCase())) throw new Error('UNAPPROVED_GITHUB_ORIGIN');
  result.repository = identity;
  const info = localIdentity ? { private: false, default_branch: null, full_name: identity } : github || JSON.parse(run('gh', ['api', `repos/${identity}`, '--jq',
    '{private: .private, default_branch: .default_branch, full_name: .full_name}']).toString('utf8'));
  if (info.full_name.toLowerCase() !== identity.toLowerCase() || typeof info.private !== 'boolean') throw new Error('GITHUB_IDENTITY_MISMATCH');
  result.private = localIdentity ? null : info.private;
  if (localIdentity) result.localOnly = true;
  result.defaultBranch = info.default_branch;
  const remoteRefs = localIdentity ? [] : parseRefs(git(['ls-remote', '--refs', origin]));
  const localRefs = parseRefs(git(['for-each-ref', '--format=%(objectname) %(refname)', 'refs/heads', 'refs/stash']));
  const current = git(['rev-parse', 'HEAD']).toString('utf8').trim();
  if (!OID.test(current)) throw new Error('INVALID_HEAD');
  if (!localRefs.some(row => row.sha === current)) localRefs.push({ sha: current, ref: 'refs/detached-current-head' });
  for (const match of git(['worktree', 'list', '--porcelain']).toString('utf8').matchAll(/^HEAD ([0-9a-f]{40})$/gm))
    if (!localRefs.some(row => row.sha === match[1])) localRefs.push({ sha: match[1], ref: 'refs/detached-worktree/' + match[1] });
  const known = knownCommits(git, remoteRefs);
  if (!known.length && remoteRefs.length) throw new Error('REMOTE_HISTORY_NOT_AVAILABLE_LOCALLY');
  onRemote({ refs: remoteRefs, tips: known }); // 이 회차의 묶기와 확인도 여기서 본 것으로 판단한다(Git보관묶음.cjs의 readRemote)
  const missing = new Set(git(['rev-list', '--stdin'], revisionInput([...new Set(localRefs.map(row => row.sha))], known))
    .toString('utf8').split(/\s+/).filter(Boolean));
  result.localRefs = localRefs.length;
  result.remoteRefs = remoteRefs.length;
  result.unpublishedCommits = missing.size;
  const candidates = [...new Set(localRefs.filter(row => missing.has(row.sha)).map(row => row.sha))];
  for (const sha of candidates) {
    onProgress();
    const row = { sha, sourceRefs: localRefs.filter(value => value.sha === sha).map(value => value.ref), targetRef: PREFIX + sha };
    result.refs.push(row);
    if (localIdentity) { row.status = 'local-only-unpublished'; continue; }
    if (!info.private) { row.status = 'public-origin-unpublished'; continue; }
    row.check = inspectNewObjects(git, sha, known);
    if (!row.check.ok) { row.status = 'blocked-by-content-policy'; continue; }
    if (!apply) { row.status = 'ready'; continue; }
    // Immutable, pinned object ID: concurrent commits cannot change this payload.
    const existing = remoteRefs.find(value => value.ref === row.targetRef);
    if (existing && existing.sha !== sha) throw new Error('IMMUTABLE_BACKUP_REF_COLLISION');
    try {
      if (!existing) git(['push', '--porcelain', pushTo, `${sha}:${row.targetRef}`]);
      const verified = parseRefs(git(['ls-remote', '--refs', origin, row.targetRef]));
      if (verified.length !== 1 || verified[0].ref !== row.targetRef || verified[0].sha !== sha) throw new Error('REMOTE_BACKUP_SHA_MISMATCH');
      row.status = 'remote-verified';
      row.verifiedAt = new Date().toISOString();
      known.push(sha);
      if (!existing) remoteRefs.push({ sha, ref: row.targetRef });
    } catch (error) { row.status = 'failed'; row.code = error.message; }
    onProgress();
  }
  result.status = result.refs.some(row => ['blocked-by-content-policy', 'public-origin-unpublished', 'local-only-unpublished', 'failed'].includes(row.status))
    ? 'attention' : result.refs.some(row => row.status === 'ready') ? 'pending' : 'success';
  result.finishedAt = new Date().toISOString();
  return result;
}
// Windows는 백신·색인기나 영수증을 읽는 다른 도구가 그 파일을 잠깐 여는 동안 이름 바꾸기를 EPERM·EACCES·EBUSY로 거절한다.
// 영수증을 몇 초마다 다시 쓰는 긴 단계(묶음·보호 소스)가 그 한 번으로 통째로 실패하지 않게 조금씩 기다리며 다시 바꾼다(10-19).
// 묶음 보존 확인은 Git보관묶음.archiveCoverage 하나가 한다(10-20): Drive 검증을 마친 묶음 사슬에서 닿는 머리는 보존된 것이다
// (그 머리를 담은 묶음이든, 새 가지 이름이 이미 묶은 커밋을 가리키든 — 10-19의 「마지막 묶음 머리」 판정을 넓힌 것).
async function reconcileEncryptedArchives(report, state, apply, seen = new Map()) {
  const archive = require('./Git보관묶음.cjs'), vault = path.dirname(state);
  const candidates = report.repositories.filter(repo => archive.archiveRefs(repo).length);
  if (!candidates.length) return;
  const progress = () => { report.heartbeatAt = report.checkedAt = new Date().toISOString(); atomicJson(state, report); };
  const heartbeat = setInterval(progress, 15000);
  const checkedArchives = [];
  try {
    if (apply) { atomicJson(state, report); await archive.main(['--vault', vault, '--state', state], seen); }
    for (const repo of candidates) {
      let coverage;
      try {
        coverage = await archive.archiveCoverage(repo, vault, { remote: seen.get(repo.name) });
        checkedArchives.push(...coverage.checked);
      } catch (error) {
        const code = fixedCode(error, 'GIT_ARCHIVE_VERIFY_FAILED');
        coverage = { rows: new Map(archive.archiveRefs(repo).map(row => [row.sha, { ok: false, code }])) };
      }
      for (const row of archive.archiveRefs(repo)) {
        const found = coverage.rows.get(row.sha) || { ok: false, code: 'GIT_ARCHIVE_NOT_CREATED' };
        if (found.ok) { row.status = 'encrypted-drive-verified'; row.fallback = found; }
        else row.fallback = { ...found, ok: false };
      }
      repo.status = repo.refs.some(row => ['blocked-by-content-policy', 'public-origin-unpublished', 'local-only-unpublished', 'failed'].includes(row.status))
        ? 'attention' : repo.refs.some(row => row.status === 'ready') ? 'pending' : 'success';
      progress();
    }
    archive.recordDriveCoverage(vault, checkedArchives);
  } finally { clearInterval(heartbeat); }
}
function requestArchiveTransfer(report, { apply, invoke = null, runPowerShell = run }) {
  const pendingCodes = new Set(['GIT_ARCHIVE_AWAITING_DRIVE', 'GIT_ARCHIVE_DRIVE_VERIFICATION_NOT_CURRENT', 'GIT_ARCHIVE_DRIVE_FILE_MISMATCH']);
  const pending = report.repositories.some(repo => (repo.refs || []).some(row => row.fallback && !row.fallback.ok && pendingCodes.has(row.fallback.code))) ||
    (report.protectedSources?.files || []).some(row => row.relativePath && row.status === 'awaiting-drive-verification');
  if (!pending) return { status: 'not-needed' };
  try {
    const query = invoke || (() => {
      const script = `
        $ErrorActionPreference = 'Stop'
        [Console]::OutputEncoding = [Text.Encoding]::UTF8
        function FailTransfer($code) {
          @{status="failed";code=$code} | ConvertTo-Json -Compress
          exit
        }
        $started = $false
        $completedFast = $false
        $t = Get-ScheduledTask -TaskName "SYNK Git 암호문 백업" -ErrorAction SilentlyContinue
        if (-not $t) { FailTransfer "GIT_ARCHIVE_TRANSFER_TASK_MISSING" }
        if (-not $t.Settings.Enabled) { FailTransfer "GIT_ARCHIVE_TRANSFER_TASK_DISABLED" }
        $i = Get-ScheduledTaskInfo -TaskName $t.TaskName
        $running = $t.State.ToString() -eq "Running"
        ${apply ? `if (-not $running) {
          $prevRunTime = $i.LastRunTime
          $before = [DateTime]::Now
          Start-ScheduledTask -TaskName $t.TaskName
          $started = $true
          $timer = [Diagnostics.Stopwatch]::StartNew()
          for ($n = 0; $n -lt 20 -and $timer.ElapsedMilliseconds -lt 5000; $n++) {
            Start-Sleep -Milliseconds 250
            $t = Get-ScheduledTask -TaskName $t.TaskName
            if (-not $t.Settings.Enabled) { FailTransfer "GIT_ARCHIVE_TRANSFER_TASK_DISABLED" }
            $i = Get-ScheduledTaskInfo -TaskName $t.TaskName
            $running = $t.State.ToString() -eq "Running"
            $completedFast = $started -and $t.State.ToString() -eq "Ready" -and
              $i.LastTaskResult -eq 0 -and $i.LastRunTime -gt $prevRunTime -and $i.LastRunTime -ge $before.AddSeconds(-5)
            if ($running -or $completedFast) { break }
          }
        }` : ''}
        if (-not $running -and -not $completedFast) { FailTransfer "GIT_ARCHIVE_TRANSFER_NOT_RUNNING" }
        $age = ([DateTime]::Now - $i.LastRunTime).TotalHours
        if ($age -lt -0.02 -or $age -gt 6) { FailTransfer "GIT_ARCHIVE_TRANSFER_OVERDUE" }
        $result = @{status="running";active=$true;enabled=$true;startedAt=$i.LastRunTime.ToUniversalTime().ToString("o")}
        if ($started) { $result.status = "started" }
        if ($completedFast) { $result.completedFast = $true }
        $result | ConvertTo-Json -Compress`;
      return JSON.parse(runPowerShell('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
        { timeout: 35000 }).toString('utf8').replace(/^\uFEFF/, ''));
    });
    const result = query({ apply });
    if (!['started', 'running', 'failed'].includes(result.status) ||
        (result.status === 'failed' && !/^GIT_ARCHIVE_TRANSFER_[A-Z_]+$/.test(result.code))) throw new Error('INVALID_TASK_RESPONSE');
    return { ...result, checkedAt: new Date().toISOString(), task: 'SYNK Git 암호문 백업' };
  } catch (_) { return { status: 'failed', code: 'GIT_ARCHIVE_TRANSFER_START_FAILED', checkedAt: new Date().toISOString() }; }
}
// 확인 실행(--check)은 묶음을 만들거나 ref를 올리지 못한다. 마지막 적용 실행 뒤에 처음 보인 커밋은 다음 적용 실행
// (2시간마다)이 맡으므로 실패로 세지 않고 따로 센다. 적용 실행에서 본 커밋은 그대로 엄격하게 본다(10-19).
function deferNewSinceApply(report, lastApply) {
  if (!lastApply || !lastApply.heads || typeof lastApply.heads !== 'object') return 0;
  let deferred = 0;
  for (const repo of report.repositories) {
    if (!Array.isArray(repo.refs) || repo.status === 'failed') continue;
    const seen = new Set(Array.isArray(lastApply.heads[repo.name]) ? lastApply.heads[repo.name] : []);
    for (const row of repo.refs) {
      if (['blocked-by-content-policy', 'public-origin-unpublished', 'local-only-unpublished', 'ready'].includes(row.status) && !seen.has(row.sha)) {
        row.status = 'awaiting-next-apply'; deferred++;
      }
    }
    repo.status = repo.refs.some(row => ['blocked-by-content-policy', 'public-origin-unpublished', 'local-only-unpublished', 'failed'].includes(row.status))
      ? 'attention' : repo.refs.some(row => row.status === 'ready') ? 'pending' : 'success';
  }
  return deferred;
}
const TRANSFER_WAITING = new Set(['GIT_ARCHIVE_AWAITING_DRIVE', 'GIT_ARCHIVE_DRIVE_VERIFICATION_NOT_CURRENT']);
function onlyArchiveTransferPending(report) {
  return report.repositories.length > 0 && !report.repositories.some(repo => repo.status === 'failed') &&
    ['started', 'running'].includes(report.archiveTransfer?.status) && report.archiveTransfer.active === true &&
    report.archiveTransfer.enabled === true && report.issues.length > 0 && report.issues.every(issue => TRANSFER_WAITING.has(issue.code));
}
function oneDriveBackupEnabled(vault) {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(vault, 'backup-health-config.json'), 'utf8').replace(/^\uFEFF/, ''));
    return Array.isArray(config?.components) && config.components.some(row => row?.id === 'onedrive');
  } catch (_) {
    return false;
  }
}
async function main(argv = process.argv.slice(2)) {
  let parent = path.join(os.homedir(), 'Documents'), state = path.join(parent, 'SYNK_원본창고', 'github-backup-status.json');
  let apply = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--apply') apply = true;
    else if (argv[i] === '--check') apply = false;
    else if (argv[i] === '--parent') parent = path.resolve(argv[++i]);
    else if (argv[i] === '--state') state = path.resolve(argv[++i]);
    else throw new Error('INVALID_ARGUMENT');
  }
  const unlock = acquireLock(state + '.lock');
  if (!unlock) { console.log(JSON.stringify({ component: 'github', status: 'already-running', state })); return 0; }
  try {
  const previous = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : {};
  const report = { schemaVersion: 1, component: 'github', mode: apply ? 'apply' : 'check',
    pid: process.pid, startedAt: new Date().toISOString(), checkedAt: new Date().toISOString(), status: 'running',
    lastSuccessAt: previous.lastSuccessAt || null, lastFailure: previous.lastFailure || null,
    lastCheckFailure: previous.lastCheckFailure || null, lastApply: previous.lastApply || null, repositories: [], issues: [] }, seen = new Map();
  atomicJson(state, report);
  const repos = fs.readdirSync(parent, { withFileTypes: true }).filter(entry => entry.isDirectory() &&
    !entry.isSymbolicLink() && fs.existsSync(path.join(parent, entry.name, '.git'))).map(entry => path.join(parent, entry.name));
  for (const repo of repos) {
    try { report.repositories.push(inspectRepository(repo, { apply, onRemote: remote => seen.set(path.basename(repo), remote), onProgress() {
      report.heartbeatAt = report.checkedAt = new Date().toISOString(); atomicJson(state, report);
    } })); }
    catch (error) { report.repositories.push({ name: path.basename(repo), path: repo, status: 'failed', code: fixedCode(error, 'GITHUB_REPOSITORY_CHECK_FAILED') }); }
    report.heartbeatAt = report.checkedAt = new Date().toISOString();
    atomicJson(state, report);
  }
  await reconcileEncryptedArchives(report, state, apply, seen);
  if (apply) report.lastApply = { at: report.startedAt,
    heads: Object.fromEntries(report.repositories.map(repo => [repo.name, (repo.refs || []).map(row => row.sha)])) };
  else report.awaitingNextApply = deferNewSinceApply(report, report.lastApply);
  // 보호 소스 보관(OneDrive 평문 사본 제외분 암호화)은 OneDrive 백업이 설정된 경우에만 실행한다(2026-12-02 OneDrive 제거).
  const vault = path.dirname(state);
  if (oneDriveBackupEnabled(vault)) {
    // 보호 소스 범위는 공용 작업본 — 운영 사본(tools/운영사본.js)에서 돌아도 기록된 sourceRoot와 같게(10-22)
    report.protectedSources = await require('./보호소스보관.cjs').reconcile({ vault, root: require('./lib/공용작업본.js').공용작업본(path.resolve(__dirname, '..')), apply,
      appliedVersions: !apply && Array.isArray(report.lastApply?.protectedSources) ? new Set(report.lastApply.protectedSources) : null,
      onProgress() { report.heartbeatAt = report.checkedAt = new Date().toISOString(); atomicJson(state, report); } });
    if (apply) report.lastApply.protectedSources = (report.protectedSources.files || []).map(row => row.sourcePath + '\n' + row.sha256);
  } else {
    report.protectedSources = { status: 'skipped', reason: 'onedrive-disabled', files: [], issues: [] };
    if (apply) report.lastApply.protectedSources = [];
  }
  report.archiveTransfer = requestArchiveTransfer(report, { apply });
  report.status = report.repositories.some(row => row.status === 'failed' || row.status === 'attention') ? 'attention'
    : report.repositories.some(row => row.status === 'pending') ? 'pending' : repos.length ? 'success' : 'failed';
  if (!['success', 'skipped'].includes(report.protectedSources.status)) report.status = 'attention';
  report.issues = report.repositories.flatMap(repo => repo.status === 'failed'
    ? [{ repository: repo.name, code: repo.code }]
    : (repo.refs || []).filter(row => ['blocked-by-content-policy', 'public-origin-unpublished', 'local-only-unpublished', 'ready', 'failed'].includes(row.status))
      .map(row => ({ repository: repo.name, code: row.code || row.fallback?.code || row.status.replaceAll('-', '_').toUpperCase(), sha: row.sha,
        paths: row.check?.violations || [] })));
  report.issues.push(...(report.protectedSources.issues || []).map(row => ({ ...row, component: 'protected-sources' })));
  if (report.archiveTransfer.status === 'failed') { report.status = 'attention'; report.issues.push({ code: report.archiveTransfer.code }); }
  if (onlyArchiveTransferPending(report)) {
    report.status = 'pending';
    for (const repo of report.repositories) if (repo.status === 'attention') repo.status = 'pending';
  }
  report.finishedAt = new Date().toISOString();
  if (report.status === 'success') report.lastSuccessAt = report.finishedAt;
  // 뒤이은 확인이 몇 분 안에 이 영수증을 새로 써서 12-25에 까닭을 잘못 짚었다. 실패한 까닭은 정기 회차와 확인마다 하나씩 이어 둔다.
  // Drive를 기다릴 뿐인 줄은 뒤로 보낸다. 서른 줄이 넘는 날도 있어 앞에서 자르면 정작 까닭이 빠진다(12-26).
  else if (report.status !== 'pending') report[apply ? 'lastFailure' : 'lastCheckFailure'] = { at: report.finishedAt, mode: report.mode,
    issues: [...report.issues].sort((a, b) => TRANSFER_WAITING.has(a.code) - TRANSFER_WAITING.has(b.code)).slice(0, 20) };
  atomicJson(state, report);
  console.log(JSON.stringify({ component: report.component, status: report.status, state,
    repositories: report.repositories.map(row => ({ name: row.name, status: row.status, unpublishedCommits: row.unpublishedCommits,
      verified: row.refs?.filter(ref => ref.status === 'remote-verified').length, code: row.code })) }));
  return report.status === 'success' || report.status === 'pending' ? 0 : 1;
  } finally { unlock(); }
}
module.exports = { inspectRepository, inspectNewObjects, remoteIdentity, parseRefs, codeContentReason, acquireLock, replaceFile,
  reconcileEncryptedArchives, deferNewSinceApply, requestArchiveTransfer, onlyArchiveTransferPending, oneDriveBackupEnabled, main, PREFIX };
if (require.main === module) main().then(code => { process.exitCode = code; }, () => {
  console.error('GITHUB_BACKUP_RUNNER_FAILED'); process.exitCode = 2;
});
