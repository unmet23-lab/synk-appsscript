'use strict';
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), os = require('node:os');
const { isDeepStrictEqual } = require('node:util');
const { readManifest, coverage, sha256, eventPath, key } = require('./contract.cjs');
const { read, write, git, loadConfig, realFolder, clone, prepare, postcheck, withLocalTemp, slotConfigs, CHECKOUT_MS } = require('./inputs.cjs');
const github = require('./github.cjs');
const { childRun } = require('./run.cjs');
const { runnerFor } = require('./legacy-profile.cjs');
const { LIST_DIGEST, testedChanges, traceEnvironment, touchedOutside } = require('./tested-tree.cjs');
const { s122TraceOnly } = require('./trace-diagnosis.cjs');
const defaultState = () => path.join(os.homedir(), 'security-audit-skill/SYNK-conditional-qa');
// A tick opens new verifications only within this budget: one verification may take 50 minutes,
// and both the scheduled task and its hidden launcher stop a tick after two hours.
const BUDGET_MS = 60 * 60_000;
// One verification adds about 5 GiB (slots, profiles, databases; 11-04), and the disk swings by more than 20 GiB within 30 minutes. Below this it only waits.
const MIN_VERIFICATION_FREE_BYTES = 15 * 1024 ** 3;
// Under load the registered browser tests stretch until they time out (S078 takes 3 s on a quiet PC and ran past its 165 s on 11-04 at 100% CPU),
// and a timeout stays a failure that someone has to look at: five of the six runs opened on a saturated PC that day ended so, after 18-40 minutes each.
// So a verification opens only on a PC that has stayed calm for a while, and another beside it needs more room. This only waits; it never relaxes a limit or a verdict.
const roomFor = ({ cpu, memory }) => (busy, freeMemory = os.freemem()) => busy !== null && busy < cpu && freeMemory >= memory;
const roomForFirst = roomFor({ cpu: 85, memory: 3 * 1024 ** 3 }), roomForAnother = roomFor({ cpu: 70, memory: 6 * 1024 ** 3 });
// Only the scheduled entry opts into this stricter policy. Never turn missing samples into idle time.
// Recheck after each start. Reserve another 4 GiB of memory and ten CPU points per extra checkout.
const idleThreshold = index => (busy, memory = os.freemem()) =>
  Number.isFinite(busy) && busy >= 0 && busy < 45 - index * 10 &&
  Number.isFinite(memory) && memory >= (8 + index * 4) * 1024 ** 3;
const idleRoom = idleThreshold(0);

// Keep the requested interval out of both not-run paths. Slices share the queue's
// own rows. Discovery appends only, so we refresh both views after every fetch.
function scheduledWindow(queue, interval) {
  if (!interval) return { active: queue, future: queue };
  const [after, through] = interval;
  github.validCommit(after); github.validCommit(through);
  const find = id => {
    const at = queue.items.findIndex(x => x.commit === id);
    if (at < 0 || at !== queue.items.findLastIndex(x => x.commit === id)) throw Error('Missing or duplicate catch-up boundary');
    return at;
  };
  const start = find(after), end = find(through);
  if (start >= end) throw Error('Invalid catch-up order');
  return { active: { items: queue.items.slice(start + 1) },
    future: { items: queue.items.slice(end + 1), fullRunSlot: queue.fullRunSlot } };
}
const CALM_MS = 2 * 60_000, ROOM_RECHECK_MS = 30_000;
// A reading only says something about a verification that has been running: right after one opens, it still shows the PC without it.
const ROOM_WARM_UP_MS = 60_000;
// A held tick ends, so the next one refetches master and looks at finished runs.
const HOLD_TICK_MS = 15 * 60_000;
// local-status turns red after 155 minutes without a worker status. That is for a stopped PC, not one waiting for room, so a held worker says so well before then.
const HOLD_NOTICE_MS = 60 * 60_000, HOLDING = 'Waiting for room on the local PC; not verified yet';
// One reading within the limits says little: on 11-04 a minute at 80% sat between hours at 100%.
// Readings go on while every checkout is busy, so a PC that stayed calm through a verification opens the next one at once.
function calmGate(hasRoom, { calmMs = CALM_MS, now = Date.now } = {}) {
  let since = null;
  return {
    observe(busy) { if (!hasRoom(busy)) since = null; else since ??= now(); },
    // A verification that just opened is not in the readings yet, so the stretch starts over.
    reset() { since = null; },
    calm: () => since !== null && now() - since >= calmMs,
  };
}
const INCOMPLETE = 'Local verification incomplete; inspect the private worker receipt';
// Browser profiles, databases and test output all live on the registered state volume.
function diskWaitFor(item, stateDir, statfs = fs.statfsSync, extra = 0) {
  if (item.status === 'publish-pending') return null;
  const { bavail, bsize } = statfs(stateDir, { bigint: true });
  const availableBytes = Number(bavail * bsize);
  const requiredBytes = MIN_VERIFICATION_FREE_BYTES + extra * 5 * 1024 ** 3;
  return availableBytes < requiredBytes ? { availableBytes, requiredBytes } : null;
}
function browserProfileDiskFull(receipt, output) {
  if (receipt.platform !== 'win32' || receipt.candidate || !receipt.inputsUnchanged || !receipt.sourceUnchanged) return false;
  const failed = receipt.phases?.filter(phase => !phase.ok);
  return !!failed?.length && failed.every(phase => {
    const reports = phase.unexpectedFailures || [], rows = phase.rows || [];
    const failedRows = rows.filter(row => row.status === 'fail');
    if (!reports.length || reports.length !== failedRows.length || !rows.every(row => ['pass', 'missing', 'fail'].includes(row.status))) return false;
    const ownProfile = path.win32.join(output, phase.profile, 'temp', 'playwright_chromiumdev_profile-').toLowerCase();
    return reports.every(({ file, name, error }) => {
      const message = error?.message || '';
      return failedRows.some(row => row.file === file && row.name === name) &&
        message.startsWith('browserType.launch:') && message.includes('Failed to create initial profile') &&
        message.split('\n').some(line => line.toLowerCase().includes(ownProfile) && /\(0x70\)/i.test(line));
    });
  });
}
// Historical receipts keep skip reasons only in the profile's event log.
function loadUnjudged(receipt, output, root = path.resolve(__dirname, '../..')) {
  try {
    const { rows, phases, touchedOutside } = receipt;
    if (receipt.candidate || receipt.inputsUnchanged !== true || receipt.sourceUnchanged !== true ||
        !Array.isArray(touchedOutside) || touchedOutside.length) return false;
    if (!Array.isArray(rows) || rows.length !== receipt.expected || new Set(rows.map(key)).size !== rows.length ||
        !rows.every(row => ['pass', 'skipped'].includes(row.status)) || !rows.some(row => row.status === 'skipped')) return false;
    if (!Array.isArray(phases) || !isDeepStrictEqual(phases.flatMap(phase => phase.rows), rows)) return false;
    for (const phase of phases) {
      if (phase.exitCode !== 0 || phase.timedOut !== false || !Array.isArray(phase.unexpectedFailures) ||
          phase.unexpectedFailures.length || !Array.isArray(phase.rows)) return false;
      const skipped = phase.rows.filter(row => row.status === 'skipped');
      if (!skipped.length) continue;
      if (!['default', 'homework', 'client'].includes(phase.profile)) return false;
      const log = fs.readFileSync(path.join(output, phase.profile, 'events.jsonl'), 'utf8');
      const events = log.split(/\r?\n/).filter(Boolean).map(JSON.parse);
      if (events.some(e => e.event === 'test:fail')) return false;
      for (const row of skipped) {
        const seen = events.filter(e => e.event === 'test:pass' && e.name === row.name && eventPath(e.file, root) === row.file);
        if (typeof row.name !== 'string' || !row.name || !row.file || seen.length !== 1 || seen[0].todo || typeof seen[0].skip !== 'string' ||
            !seen[0].skip.includes(' not judged in a loaded run: loaded, before cpu ')) return false;
      }
    }
    return true;
  } catch { return false; }
}
const due = (row, now = Date.now()) => ['queued', 'running', 'publish-pending'].includes(row.status) || (row.status === 'retry' && now >= row.retryAt);
// Publish an already verified receipt first. Alternate current/recent work with
// the oldest ready entry, so a stream of new pushes cannot starve the backlog.
// Selection never deletes or passes an older commit.
function nextItem(queue, head, attempted = new Set(), now = Date.now(), requestedCommit = null) {
  const ready = queue.items.filter(row => due(row, now) && !attempted.has(row.commit));
  if (requestedCommit !== null) {
    const matches = queue.items.filter(row => row.commit === requestedCommit);
    if (matches.length !== 1) throw Error('Choose one commit already registered in the local queue');
    if (!attempted.has(requestedCommit) && matches[0].status === 'failed') throw Error('Register the failed commit with retry.cjs before verifying it again');
    return ready.find(row => row.commit === requestedCommit);
  }
  const oldest = queue.nextTurn === undefined ? attempted.size % 2 === 1 : queue.nextTurn === 'oldest';
  // The scheduled full run of the newest master goes before both turns (README #run-criterion).
  return ready.find(row => row.status === 'publish-pending') || ready.find(row => row.fullRun) ||
    (oldest ? ready[0] : ready.find(row => row.commit === head) || ready.at(-1));
}
function advanceTurn(queue) {
  if (!['recent', 'oldest'].includes(queue.nextTurn)) throw Error('Invalid queue turn');
  queue.nextTurn = queue.nextTurn === 'recent' ? 'oldest' : 'recent';
}
// A lid-close sleep interrupts a run instead of failing a test (2026-11-01: two tutor tests ended at 606 s across a ten-minute sleep).
// Kernel-Power 42 (entering sleep) or 107 (resume) inside the run marks it interrupted; an unreadable log counts as no sleep.
function sleptDuring(from, to, { platform = process.platform, run = cp.execFileSync } = {}) {
  if (platform !== 'win32') return false;
  const range = `@SystemTime>='${new Date(from).toISOString()}' and @SystemTime<='${new Date(to).toISOString()}'`;
  try { return /<Event[\s>]/.test(run('wevtutil.exe', ['qe', 'System', `/q:*[System[Provider[@Name='Microsoft-Windows-Kernel-Power'] and (EventID=42 or EventID=107) and TimeCreated[${range}]]]`, '/c:1', '/f:xml'], { encoding: 'utf8', windowsHide: true, timeout: 30_000 })); }
  catch { return false; }
}
function failureDisposition(error, startedAt, { slept = sleptDuring, now = new Date() } = {}) {
  if (error.code === 'ENOSPC') return { interrupted: false, status: 'retry', publicationState: 'pending',
    description: 'Local storage is full; awaiting a fresh complete verification' };
  if (error.code === 'LOAD_UNJUDGED') return { interrupted: false, status: 'retry', publicationState: 'pending',
    description: 'PC load left timing targets unjudged; awaiting a fresh complete run' };
  const interrupted = error.code === 'TEST_FAILURE' && slept(startedAt, now);
  return { interrupted, status: error.code === 'TEST_FAILURE' && !interrupted ? 'failed' : 'retry',
    publicationState: interrupted ? 'pending' : 'failure',
    description: interrupted ? 'System sleep interrupted verification; awaiting a fresh complete run' : INCOMPLETE };
}
// A trace receipt stays failed even when every case passed. Only verify() can attest that the trace was the sole failure.
function failureText(output, item = {}) {
  try {
    const bytes = fs.readFileSync(path.join(output, 'result.json')), receipt = JSON.parse(bytes);
    if (item.traceReceiptSha256 || receipt.touchedOutside?.length) {
      if (receipt.commit !== item.commit || sha256(bytes) !== item.traceReceiptSha256) return INCOMPLETE;
      return github.traceDescription(receipt.expected, receipt.manifestDigest, 'S122');
    }
    const ids = receipt.rows.filter(row => row.status !== 'pass').map(row => row.id);
    if (receipt.sourceUnchanged !== true || receipt.inputsUnchanged !== true || !ids.length || receipt.rows.length !== receipt.expected || !ids.every(id => /^S\d{3,}$/.test(id))) return INCOMPLETE;
    return github.failureDescription(receipt.passed, receipt.expected, ids);
  } catch { return INCOMPLETE; }
}
function extendQueue(state, head, commits) {
  github.validCommit(head);
  for (const commit of commits) {
    github.validCommit(commit);
    if (!state.items.some(item => item.commit === commit)) state.items.push({ commit, status: 'queued' });
  }
  state.seen = head; return state;
}

// Only the lock holder writes conditional-qa/local. Do not re-register the
// historical backlog or overwrite a result when recovering a saved queue.
function registerPending(items, publish, limit = 20) {
  const waiting = [];
  for (const item of items) {
    if (!item.registrationPending || item.status === 'not-run-pending') continue;
    if (item.status === 'queued') waiting.push(item);
    else delete item.registrationPending;
  }
  // A long outage must not make the newest pushes wait behind the entire backlog.
  // Reserve every second attempt for an old entry, even if the API is failing.
  let sent = 0, left = 0, right = waiting.length - 1;
  for (let i = 0; i < limit && left <= right; i++) {
    const item = i % 2 === 0 && limit > 1 ? waiting[right--] : waiting[left++];
    try {
      publish(item.commit, 'pending', 'WAIT local verification queued on the PC');
      delete item.registrationPending;
      item.resumePending = true;
      sent++;
    } catch (error) {
      console.error('PC registration deferred:', error.message);
    }
  }
  return sent;
}
function acquire(state, { reclaimDead = true, deferIfBusy = false } = {}) {
  const file = path.join(state, 'worker.lock');
  if (fs.existsSync(file)) {
    if (!reclaimDead) throw Error('Local verifier is already running or the lock was abandoned. Check its owner before resuming.');
    const owner = read(file); let alive = true;
    if (!Number.isSafeInteger(owner?.pid) || owner.pid <= 0 || owner.pid > 0x7fffffff)
      throw Error('Invalid worker lock PID');
    const created = Date.parse(owner.createdAt);
    if (deferIfBusy && (!Number.isFinite(created) || new Date(created).toISOString() !== owner.createdAt || created > Date.now()))
      throw Error('Invalid worker lock timestamp');
    try { process.kill(owner.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; else throw error; }
    if (alive) {
      // The scheduler may wake during a manual verification. An old or
      // malformed lock is still an error, including a possible recycled PID.
      if (deferIfBusy && Date.now() - created < 2 * 3600_000) return null;
      throw Error('Local verifier is already running');
    }
    // Remove only the dead worker's exact lock, never a process selected by its name.
    fs.unlinkSync(file);
  }
  let fd;
  try { fd = fs.openSync(file, 'wx'); }
  catch (error) { if (error.code === 'EEXIST') throw Error('Local verifier is already running'); throw error; }
  try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() })); }
  catch (error) { fs.closeSync(fd); fs.unlinkSync(file); throw error; }
  fs.closeSync(fd);
  return () => { if (read(file).pid !== process.pid) throw Error('Worker lock ownership changed'); fs.unlinkSync(file); };
}
function initialize(stateDir, firstCommit) {
  stateDir = realFolder(stateDir);
  github.validCommit(firstCommit); const config = loadConfig(stateDir), root = clone(config);
  git(root, ['fetch', 'origin', 'master']);
  git(root, ['merge-base', '--is-ancestor', firstCommit, 'origin/master']);
  const file = path.join(stateDir, 'queue.json');
  if (fs.existsSync(file)) return read(file);
  const seen = git(root, ['rev-parse', `${firstCommit}^`]);
  const state = { version: 1, activatedAt: new Date().toISOString(), seen, items: [], nextTurn: 'recent' };
  write(file, state); return state;
}
// A slot's clone has not seen what the scheduled checkout just fetched.
function ensureCommit(root, commit) {
  try { git(root, ['cat-file', '-e', `${commit}^{commit}`], { stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { git(root, ['fetch', 'origin', 'master']); }
}
async function verify(config, commit, output, serialRetry = false) {
  ensureCommit(config.root, commit);
  const run = temp => verifyInFolder(config, commit, output, serialRetry, temp);
  return process.platform === 'win32' ? withLocalTemp(run) : run();
}
async function verifyInFolder(config, commit, output, serialRetry, temp) {
  const context = prepare(config, commit, { temp }), manifest = readManifest(config.root), cases = manifest.cases.filter(row => row.route === 'local');
  fs.mkdirSync(output, { recursive: true });
  const trace = path.join(output, 'tested-tree-trace');
  const execution = await childRun([runnerFor(config.root), '--route', 'local', '--output', output, '--context', path.join(config.state, 'context.json')],
    { cwd: config.root, env: { ...process.env, SYNK_QA_SERIAL_RETRY: serialRetry ? '1' : '0', ...traceEnvironment(config.root, trace) }, log: path.join(output, 'runner.log'), timeoutMs: 50 * 60_000 });
  const receipt = read(path.join(output, 'result.json'));
  receipt.inputsUnchanged = postcheck(context);
  receipt.testedTree = LIST_DIGEST; receipt.touchedOutside = touchedOutside(trace);
  const completeBeforeTrace = receipt.ok === true && execution.exitCode === 0 && execution.timedOut === false &&
    receipt.inputDigest === context.inputDigest && !git(config.root, ['status', '--porcelain', '--untracked-files=no'], { timeout: CHECKOUT_MS });
  const expected = { commit, digest: manifest.digest, cases };
  receipt.ok = completeBeforeTrace && !receipt.touchedOutside.length;
  const file = path.join(output, 'result.json');
  write(file, receipt);
  if (!coverage(receipt, expected)) {
    const error = Error(receipt.touchedOutside.length ? `Tests touched docs left out of the checkout: ${receipt.touchedOutside.slice(0, 5).join(', ')}` : `Local tests incomplete: ${receipt.passed}/${cases.length}`);
    const ownInput = receipt.commit === commit && receipt.manifestDigest === manifest.digest && receipt.inputDigest === context.inputDigest;
    error.code = ownInput && browserProfileDiskFull(receipt, output) ? 'ENOSPC' :
      ownInput && loadUnjudged(receipt, output, config.root) ? 'LOAD_UNJUDGED' : 'TEST_FAILURE';
    if (completeBeforeTrace && receipt.touchedOutside.length) {
      try {
        if (s122TraceOnly({ ...receipt, ok: true }, expected, trace)) {
          // inputs.write serializes these precise bytes. Bind diagnosis to them across failed publication and retries.
          error.traceReceiptSha256 = sha256(JSON.stringify(receipt, null, 2) + '\n');
        }
      } catch { /* An incomplete or unreadable proof leaves the original failure generic. */ }
    }
    throw error;
  }
  return { receipt, count: cases.length, digest: manifest.digest };
}
// The flag stays until the commit's runs have settled, so a failed call or a run still in progress is looked at again.
// Least recently tried first: a commit that cannot settle yet never keeps the others from being looked at.
function resumeFinished(queue, resume = github.resumeWaitingWorkflow, now = Date.now()) {
  const flagged = queue.items.filter(row => row.resumePending && row.status !== 'not-run-pending').sort((a, b) => (a.resumeTriedAt || 0) - (b.resumeTriedAt || 0));
  for (const item of flagged.slice(0, 10)) {
    item.resumeTriedAt = now;
    try { item.resumePending = !resume(item.commit, { localPassed: item.status === 'passed', registrationOnly: ['queued', 'not-run'].includes(item.status) }); delete item.resumeError; }
    catch (error) { item.resumeError = error.message.slice(0, 500); }
  }
}
// A commit with a local result and a cancelled run has to be woken even if its item settled earlier. Each attempt of a run is looked at once.
// A failure that could not be published still reads as running, so waking its run would only cancel it again.
function markCancelledRuns(queue, cancelled) {
  for (const item of queue.items) {
    const run = cancelled.get(item.commit);
    if (run && (item.status === 'passed' || (item.status === 'failed' && !item.publicationError)) && item.checkedRun !== run) { item.checkedRun = run; item.resumePending = true; }
  }
}
// A failure that could not be published still reads as running. It is published again, and only then is its run woken.
function republishFailures(queue, publish = github.publish) {
  for (const item of queue.items.filter(row => row.status === 'failed' && row.publicationError).slice(0, 10)) {
    try { publish(item.commit, 'failure', failureText(item.output, item)); delete item.publicationError; item.resumePending = true; }
    catch { /* Tried again between verifications. */ }
  }
}
function checkSavedReceipt(root, item, runGit = git) {
  const receipt = read(path.join(item.output, 'result.json'));
  const savedManifest = JSON.parse(runGit(root, ['show', `${item.commit}:tools/conditional-qa/cases.json`]));
  const expected = savedManifest.cases.filter(row => row.route === 'local'), digest = sha256(JSON.stringify(savedManifest));
  if (item.digest !== digest || item.count !== expected.length || !receipt.inputsUnchanged || !coverage(receipt, { commit: item.commit, digest, cases: expected })) throw Error('Saved local proof is incomplete');
}
// The criterion since 11-24 (README #run-criterion): only commits that touched the tested paths are measured, and the newest master is measured in full a few times a day.
// The tested paths are the checkout itself (tested-tree.json), which every run re-proves with its trace. Everything else is "not run": a pending status that names itself,
// never a pass and never a failure. A commit only ever gets "not run" before any run of its own, so it never covers a result.
const NOT_RUN = 'NOT RUN:';
// Four full runs a day: the queue never holds more than about six hours of code commits, far inside local-status's 72 hours, for 4 of the 115-212 runs a day (11-16~23).
const FULL_RUN_EVERY_MS = 6 * 3600_000;
// Not-run statuses wake no hosted run, but each is one GitHub write. 60 a round keeps under the secondary limit on content creation.
const NOT_RUN_PER_ROUND = 60;
const notRunText = ({ reason, by }) => reason === 'superseded' ? `${NOT_RUN} later master ${by.slice(0, 12)} passed in full; not a pass` : `${NOT_RUN} tested paths unchanged; not a pass`;
const notRunYet = row => ['not-run', 'not-run-pending'].includes(row.status);
function markNotRun(item, notRun) {
  Object.assign(item, { status: 'not-run-pending', notRun });
  for (const key of ['awaitsParent', 'carriedFrom', 'carryError', 'retryAt', 'error']) delete item[key];
}
// A commit that changed nothing under test is not run. A carried pass that a stopped tick left unpublished (the criterion before 11-24) is not published any more.
// A full-run target is measured even when it changed nothing. A history that cannot be read marks nothing, so its commits are simply measured.
function markUntouched(queue, root, head, { runGit = git, now = Date.now() } = {}) {
  let marked = 0;
  for (const row of queue.items) {
    delete row.awaitsParent;
    if (row.status === 'publish-pending' && row.carriedFrom) { markNotRun(row, { reason: 'untouched', at: new Date(now).toISOString() }); marked++; }
  }
  const open = row => row.status === 'queued' && !row.fullRun, start = queue.items.findIndex(open);
  if (start < 0) return marked;
  let changes;
  try { changes = testedChanges(root, start ? queue.items[start - 1].commit : `${queue.items[0].commit}^`, head, runGit); }
  catch (error) { console.error(`Nothing marked not run this time: ${error.message}`); return marked; }
  // The first item of all has no parent in the queue, so it is always measured.
  for (let n = Math.max(start, 1); n < queue.items.length; n++) {
    const item = queue.items[n], change = changes.get(item.commit);
    if (!open(item) || change?.unchanged !== true || change.parent !== queue.items[n - 1].commit) continue;
    markNotRun(item, { reason: 'untouched', at: new Date(now).toISOString() }); marked++;
  }
  return marked;
}
// After a full run of the newest master passed, the code commits before it that no run reached are not run. One that ran, failed, or was asked for again keeps its own result.
function supersede(queue, proof, now = Date.now()) {
  let marked = 0;
  for (const row of queue.items.slice(0, queue.items.indexOf(proof))) {
    if (row.status !== 'queued') continue;
    delete row.fullRun; markNotRun(row, { reason: 'superseded', by: proof.commit, at: new Date(now).toISOString() }); marked++;
  }
  return marked;
}
// Each slot measures the newest master once, ahead of every other turn. A stale target that never ran goes back to the ordinary rules.
function scheduleFullRun(queue, head, now = Date.now(), everyMs = FULL_RUN_EVERY_MS) {
  const slot = Math.floor(now / everyMs) * everyMs, item = queue.items.findLast(row => row.commit === head);
  if (!item || (queue.fullRunSlot !== undefined && Date.parse(queue.fullRunSlot) >= slot)) return null;
  for (const row of queue.items) if (row !== item && row.fullRun && row.status === 'queued') delete row.fullRun;
  queue.fullRunSlot = new Date(slot).toISOString(); item.fullRun = queue.fullRunSlot;
  if (notRunYet(item)) { item.status = 'queued'; delete item.notRun; }
  if (item.status === 'passed') supersede(queue, item, now);
  return item;
}
// New arrivals first: their hosted run fails until the PC has registered them, so they must not wait behind a long list (12-24: 1,116 old lines at once).
// Then oldest first, so the oldest commit waiting in local-status settles first. A failed call stops the round and is tried again at the next.
function publishNotRun(queue, publish = github.publish, limit = NOT_RUN_PER_ROUND) {
  let published = 0;
  const lines = queue.items.filter(row => row.status === 'not-run-pending');
  for (const row of [...lines.filter(row => row.registrationPending).reverse(), ...lines.filter(row => !row.registrationPending)]) {
    if (published >= limit) break;
    try { publish(row.commit, 'pending', notRunText(row.notRun), undefined, row.notRun.by || row.commit); row.status = 'not-run'; delete row.notRunError;
      if (row.registrationPending) { delete row.registrationPending; row.resumePending = true; }
      published++;
    }
    catch (error) { row.notRunError = error.message.slice(0, 300); break; }
  }
  return published;
}
// A passed run keeps its receipt, TAP and events. Its screens, database and temp files are 70 MB a run: at 300 runs a day that outgrows this disk
// before a daily sweep comes round, and nothing reads them again. A failed or unfinished run keeps everything; the space guard sweeps what a crash left behind.
const KEPT_PROFILE_FILES = new Set(['tests.tap', 'events.jsonl', 'process.log']);
function trimPassedRun(output) {
  for (const profile of fs.readdirSync(output, { withFileTypes: true })) {
    if (!profile.isDirectory()) continue;
    const folder = path.join(output, profile.name);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.isFile() && KEPT_PROFILE_FILES.has(entry.name)) continue;
      try { fs.rmSync(path.join(folder, entry.name), { recursive: true, force: true, maxRetries: 2 }); } catch { /* Still locked: the space guard takes it later. */ }
    }
  }
}
function cpuMeter({ cpus = os.cpus, now = Date.now, windowMs = 20_000 } = {}) {
  const sample = () => cpus().reduce((sum, { times }) => ({ idle: sum.idle + times.idle, total: sum.total + times.user + times.nice + times.sys + times.idle + times.irq }), { idle: 0, total: 0 });
  let from = sample(), at = now(), busy = null;
  return () => {
    if (now() - at >= windowMs) {
      const to = sample();
      if (to.total > from.total) busy = Math.round(100 * (1 - (to.idle - from.idle) / (to.total - from.total)));
      from = to; at = now();
    }
    return busy;
  };
}
// Runs one job per checkout, opening each when mayOpenFirst or mayOpenAnother allows. A job holds its checkout until it settles, and can give it up for this tick.
// The pool never returns while a job runs, so the caller's lock outlives every verification, and a failure stops new jobs without abandoning the others.
async function runPool({ slots, pick, run, mayOpenFirst = () => true, mayOpenAnother = () => true, finished = () => {}, watch = () => {}, recheckMs = ROOM_RECHECK_MS }) {
  const free = [...slots], running = new Set();
  let fatal = null, settled = 0, openedAt = 0;
  for (;;) {
    let waiting = false;
    try {
      watch();
      while (!fatal && free.length) {
        if (!(running.size ? mayOpenAnother(Date.now() - openedAt) : mayOpenFirst())) { waiting = true; break; }
        const item = pick();
        if (!item) break;
        const slot = free.shift();
        // run() goes up to its first await before the next pick(), so the turn it takes is seen by that pick().
        const job = run(item, slot).then(outcome => { if (!outcome?.retireSlot) free.unshift(slot); }, error => { fatal ??= error; }).finally(() => { running.delete(job); settled++; });
        running.add(job); openedAt = Date.now();
      }
    } catch (error) { fatal ??= error; }
    if (!running.size && (fatal || !waiting)) break;
    const before = settled; let timer;
    await Promise.race([...running, new Promise(resolve => { timer = setTimeout(resolve, recheckMs); })]);
    clearTimeout(timer);
    if (settled !== before && !fatal) { try { finished(); } catch (error) { fatal = error; } }
  }
  if (fatal) throw fatal;
}
// A manual list is a fixed subset of the registered queue. Its entries are the
// queue's own rows, so each checkout still writes and validates its own proof.
function selectBatch(queue, commits) {
  const bySha = new Map(commits.map(commit => [commit, null]));
  for (const row of queue.items) {
    if (!bySha.has(row.commit)) continue;
    if (bySha.get(row.commit)) throw Error('Duplicate registered commit');
    bySha.set(row.commit, row);
  }
  const items = [...bySha.values()];
  if (items.some(row => !row)) throw Error('Choose commits already registered in the local queue');
  if (items.some(notRunYet)) throw Error('A not-run entry is not queued for a manual batch');
  return items;
}
function batchExit(rows) {
  if (rows.some(row => ['queued', 'retry', 'running', 'publish-pending'].includes(row.status) ||
    row.resumePending || row.publicationError)) return 2;
  return rows.every(row => row.status === 'passed') ? 0 : 1;
}
async function tick(stateDir, { idleOnly = false, interval = null, budgetMs = BUDGET_MS, slept = sleptDuring, requestedCommit = null, requestedCommits = null, waitForRoom = false, fullRunEveryMs = null, notRunPerRound = NOT_RUN_PER_ROUND, hub = github, runGit = git, cloneRoot = clone, verifyCommit = verify, first = roomForFirst, room = roomForAnother, meter = cpuMeter(), recheckMs = ROOM_RECHECK_MS, warmUpMs = ROOM_WARM_UP_MS, calmMs = CALM_MS, holdTickMs = HOLD_TICK_MS, statfs = fs.statfsSync } = {}) {
  if (requestedCommit !== null) github.validCommit(requestedCommit);
  const scheduled = requestedCommit === null && requestedCommits === null;
  if ((idleOnly || interval) && !scheduled) throw Error('Scheduled options cannot be mixed with manual verification');
  if (idleOnly) {
    first = idleRoom;
    // Release the lock before the next ten-minute trigger on a busy PC.
    holdTickMs = Math.min(holdTickMs, 5 * 60_000);
  }
  if (requestedCommits !== null) {
    if (requestedCommit !== null || !Array.isArray(requestedCommits) || !requestedCommits.length ||
        requestedCommits.length > 300 || new Set(requestedCommits).size !== requestedCommits.length)
      throw Error('Choose 1-300 distinct registered commits without a single target');
    requestedCommits.forEach(github.validCommit);
  }
  // The receipts, the run folders and the disk check follow the state to its real folder, like the checkouts (inputs.cjs realFolder).
  stateDir = realFolder(stateDir);
  const config = loadConfig(stateDir), release = acquire(stateDir, { reclaimDead: scheduled, deferIfBusy: idleOnly });
  if (!release) return { deferred: 'worker-busy' };
  const queueFile = path.join(stateDir, 'queue.json'), started = Date.now();
  try {
    const root = cloneRoot(config), queue = read(queueFile); let head, notRunPublished = 0;
    if (queue.version !== 1 || !Array.isArray(queue.items)) throw Error('Invalid local queue');
    // Upgrade an existing queue once. Its next turn then survives every tick/restart.
    if (queue.nextTurn === undefined) queue.nextTurn = 'recent';
    if (!['recent', 'oldest'].includes(queue.nextTurn)) throw Error('Invalid queue turn');
    // A save says nothing about the tests (11-05 at 100% CPU: 4db22931 passed, the save threw into the result's catch, and a failure followed 11 seconds later).
    // What is in memory stays right, the next save catches up, and a restart only looks at the same commit again.
    let queueNotSaved = null;
    const save = () => { try { write(queueFile, queue); } catch (error) { queueNotSaved = error.message.slice(0, 300); console.error(`The queue was not saved: ${error.message}`); } };
    // Refetched after every verification, so commits pushed meanwhile join this tick instead of waiting for the next one.
    // The queue is read once: every writer holds the lock, and a running verification keeps pointing at these same items.
    let active = queue, future = queue;
    const refresh = () => {
      runGit(root, ['fetch', 'origin', 'master']); head = runGit(root, ['rev-parse', 'origin/master']);
      github.validCommit(queue.seen); runGit(root, ['merge-base', '--is-ancestor', queue.seen, head]);
      const commits = runGit(root, ['rev-list', '--reverse', '--first-parent', `${queue.seen}..${head}`]).split(/\r?\n/).filter(Boolean);
      const offset = queue.items.length;
      extendQueue(queue, head, commits);
      for (const item of queue.items.slice(offset)) item.registrationPending = true;
      if (scheduled) {
        ({ active, future } = scheduledWindow(queue, interval));
        if (future.items.length) markUntouched(future, root, head, { runGit });
        // Off unless the scheduled entry asks for it (main below), so a requested verification never moves the schedule.
        if (fullRunEveryMs && future.items.length) {
          scheduleFullRun(future, head, Date.now(), fullRunEveryMs);
          queue.fullRunSlot = future.fullRunSlot;
        }
      }
      save();
      // A manual request must never publish on behalf of unrelated arrivals.
      const registrations = scheduled ? queue.items : queue.items.filter(item =>
        requestedCommits ? requestedCommits.includes(item.commit) : item.commit === requestedCommit);
      if (registerPending(registrations, hub.publish)) save();
    };
    // Between verifications too: one tick can last two hours while a finished commit's run stays unresolved.
    refresh();
    const batch = requestedCommits === null ? null : selectBatch(queue, requestedCommits);
    // Check a saved pass before it can wake a cancelled workflow. Never rewrite
    // the historical queue status on a missing or damaged receipt.
    const invalid = new Map();
    for (const item of batch || []) {
      if (!['passed', 'publish-pending'].includes(item.status)) continue;
      try { checkSavedReceipt(root, item, runGit); }
      catch (error) { invalid.set(item.commit, error.message.slice(0, 300)); }
    }
    const scope = batch ? { items: batch.filter(item => !invalid.has(item.commit)) } : { get items() { return active.items; } };
    const settle = () => { republishFailures(scope, hub.publish); resumeFinished(scope, hub.resumeWaitingWorkflow); notRunPublished += publishNotRun(scope, hub.publish, notRunPerRound); save(); };
    try { markCancelledRuns(scope, hub.cancelledRuns()); } catch (error) { console.error(`Cancelled runs were not listed: ${error.message}`); }
    settle();
    // An interrupted process or network publication is resumed; a failed test stays explicitly failed.
    // Each commit is attempted once per tick, so an unavailable API cannot spin on the same publication.
    const attempted = new Set(), calmFirst = calmGate(first, { calmMs });
    const extras = (idleOnly ? [idleThreshold(1), idleThreshold(2)] : [room]).map(test => calmGate(test, { calmMs }));
    // Only an explicit catch-up schedule can borrow installed, validated checkouts.
    const catchUp = idleOnly && interval && active.items.filter(item => due(item, Date.now())).length > 1;
    const checkouts = requestedCommit !== null || (idleOnly && !catchUp) ? [config] :
      [config, ...slotConfigs(stateDir).slice(0, idleOnly ? 2 : undefined)];
    let diskWait = null, busy = null, held = 0, holdingSince = null;
    // One wave per scheduled tick. Finish in-flight tests, then hand the lock back to manual requests.
    let opened = 0, waveClosed = false;
    const spent = () => (idleOnly && (waveClosed || opened >= checkouts.length)) || Date.now() - started >= budgetMs || (holdingSince !== null && Date.now() - holdingSince >= holdTickMs);
    const next = () => {
      const now = Date.now();
      if (requestedCommits === null) return nextItem({ items: active.items, nextTurn: queue.nextTurn }, head, attempted, now, requestedCommit);
      // Failed tests still need an explicit retry.cjs request. A full-run target
      // checked here must not supersede a single older commit.
      const ready = scope.items.filter(row => !attempted.has(row.commit) && due(row, now));
      return ready.find(row => row.status === 'publish-pending') ||
        ready.find(row => row.status !== 'retry') || ready[0];
    };
    const pick = () => {
      diskWait = null;
      if (spent()) return undefined;
      const item = next();
      if (!item) return undefined;
      diskWait = diskWaitFor(item, stateDir, statfs, idleOnly ? opened : 0);
      if (diskWait) return undefined;
      attempted.add(item.commit);
      if (item.status !== 'publish-pending') opened++;
      return item;
    };
    const run = async (item, checkout) => {
      runGit(root, ['merge-base', '--is-ancestor', item.commit, head]);
      try {
        if (item.status !== 'publish-pending') {
          if (scheduled) advanceTurn(queue);
          calmFirst.reset(); extras.forEach(gate => gate.reset());
          item.status = 'running'; item.startedAt = new Date().toISOString(); item.slot = checkout === config ? 1 : Number(path.basename(checkout.state)); item.cpuAtStart = busy;
          delete item.resumePending; delete item.traceReceiptSha256; save();
          hub.publish(item.commit, 'pending', 'Running the registered local conditional tests');
          item.output = path.join(stateDir, 'runs', `${item.commit}-${Date.now()}`);
          const result = await verifyCommit(checkout, item.commit, item.output, Boolean(item.retryRequest));
          item.count = result.count; item.digest = result.digest; item.status = 'publish-pending'; save();
        }
        // Re-read the receipt after a process restart, rather than trusting queue.json's success flag.
        try { checkSavedReceipt(root, item, runGit); }
        catch (error) {
          if (!batch) throw error;
          invalid.set(item.commit, error.message.slice(0, 300));
          return {};
        }
        // A timed-out call says nothing about the tests (11-05: gh at 100% CPU put a failure on a commit that had passed, and local-status alerted). The result stays saved for the next tick.
        try { hub.publish(item.commit, 'success', github.description(item.count, item.digest)); }
        catch (error) { item.error = `Not published yet: ${error.message}`.slice(0, 1000); save(); return {}; }
        item.status = 'passed'; item.endedAt = new Date().toISOString(); item.resumePending = true; delete item.error; delete item.publicationError;
        if (item.fullRun && scheduled && future.items.includes(item)) supersede(future, item);
        save();
      } catch (error) {
        item.error = error.message.slice(0, 1000);
        let publicationState = 'failure', description = INCOMPLETE, retireSlot = false;
        if (item.status !== 'publish-pending') {
          const disposition = failureDisposition(error, item.startedAt, { slept });
          if (disposition.interrupted) item.error = `Interrupted by system sleep; verifying again. ${item.error}`.slice(0, 1000);
          item.status = disposition.status; item.retryAt = Date.now() + 15 * 60_000;
          ({ publicationState, description } = disposition);
          if (publicationState === 'failure' && error.code === 'TEST_FAILURE') {
            if (error.traceReceiptSha256) item.traceReceiptSha256 = error.traceReceiptSha256;
            description = failureText(item.output, item);
          }
          // Not a test result: this checkout or the network is the suspect, so it stops for this tick instead of failing every commit it is handed.
          retireSlot = !['TEST_FAILURE', 'ENOSPC', 'LOAD_UNJUDGED'].includes(error.code);
        }
        try {
          hub.publish(item.commit, publicationState, description);
          delete item.publicationError;
          // Wake legacy cancelled runs after publishing a failure. New runs show it on the PC status.
          if (publicationState === 'failure') item.resumePending = true;
        } catch { item.publicationError = true; }
        save();
        return { retireSlot };
      }
      // Outside the result's try: a file left locked or a missing folder never turns a published pass into anything else.
      try { trimPassedRun(item.output); } catch (error) { console.error(`Passed run was not trimmed: ${error.message}`); }
    };
    // An unattended request waits only for its own verification. Publishing a saved receipt needs no spare checkout.
    const nothingToHold = () => {
      if (spent() || (requestedCommit !== null && !waitForRoom)) return true;
      const item = next();
      return !item || item.status === 'publish-pending';
    };
    const gated = allowedNow => sinceOpened => {
      if (nothingToHold()) return true;
      const allowed = allowedNow(sinceOpened);
      if (!allowed) held++;
      return allowed;
    };
    const watch = () => { busy = meter(); calmFirst.observe(busy); extras.forEach(gate => gate.observe(busy)); };
    const mayOpenFirst = gated(() => { const calm = calmFirst.calm(); holdingSince = calm ? null : holdingSince ?? Date.now(); return calm; });
    const mayOpenAnother = gated(sinceOpened => sinceOpened >= warmUpMs &&
      (idleOnly && opened === 0 ? calmFirst : extras[idleOnly ? opened - 1 : 0]).calm());
    const finished = () => {
      if (idleOnly && opened) waveClosed = true;
      refresh(); settle();
    };
    await runPool({ slots: checkouts, pick, run, recheckMs, watch, finished, mayOpenFirst, mayOpenAnother });
    if (scheduled && holdingSince !== null && Date.now() - (queue.heldNoticeAt || 0) >= HOLD_NOTICE_MS) {
      // On a commit nothing has verified yet, so it replaces no result. Pending is never a pass.
      const newest = active.items.findLast(row => row.status === 'queued');
      try { if (newest) { hub.publish(newest.commit, 'pending', HOLDING); queue.heldNoticeAt = Date.now(); save(); } }
      catch (error) { console.error(`The hold notice was not published: ${error.message}`); }
    }
    const fullRun = queue.fullRunSlot && queue.items.findLast(row => row.fullRun === queue.fullRunSlot);
    const summary = { checkedAt: new Date().toISOString(), head, slots: checkouts.length, roomHeld: held, ...(holdingSince !== null && { holdingAtCpu: busy }), ...(diskWait && { diskWait }), ...(queueNotSaved && { queueNotSaved }), queued: queue.items.filter(row => row.status === 'queued').length,
      notRun: queue.items.filter(notRunYet).length, notRunPublished, ...(fullRun && { fullRun: { slot: fullRun.fullRun, commit: fullRun.commit, status: fullRun.status } }),
      incomplete: queue.items.filter(row => row.status !== 'passed').length,
      passed: queue.items.filter(row => row.status === 'passed').length, failed: queue.items.filter(row => row.status === 'failed').length,
      items: queue.items.slice(-5).map(({ commit, status, error }) => ({ commit, status, error })) };
    if (requestedCommit !== null) {
      const selected = queue.items.find(row => row.commit === requestedCommit);
      if (!selected) throw Error('Choose one commit already registered in the local queue');
      if (selected.status === 'passed' && !attempted.has(requestedCommit)) checkSavedReceipt(root, selected, runGit);
      summary.requested = { commit: requestedCommit, status: selected.status, attempted: attempted.has(requestedCommit) };
    }
    if (batch) {
      summary.batchDigest = sha256(JSON.stringify(requestedCommits));
      summary.batch = batch.map(({ commit, status, resumePending, resumeError, error, publicationError }) => invalid.has(commit)
        ? { commit, status: 'invalid-receipt', attempted: attempted.has(commit), error: invalid.get(commit) }
        : { commit, status, attempted: attempted.has(commit),
            ...(error && { error }), ...(publicationError && { publicationError }),
            ...(resumePending && { resumePending: true, ...(resumeError && { resumeError }) }) });
    }
    write(path.join(stateDir, 'last-run.json'), summary); console.log(JSON.stringify(summary)); return summary;
  } finally { release(); }
}
if (require.main === module) {
  // Task Scheduler starts the worker below normal priority and every test, server and browser under it inherits that;
  // on a busy PC they starved (a browser launch exceeded 30 s). Children started after this run at normal priority.
  try { if (os.getPriority() > os.constants.priority.PRIORITY_NORMAL) os.setPriority(os.constants.priority.PRIORITY_NORMAL); } catch {}
  const args = process.argv.slice(2), stateDir = args.includes('--state') ? args[args.indexOf('--state') + 1] : defaultState();
  const targetIndex = args.indexOf('--registered-commit');
  if (targetIndex >= 0 && (args.includes('--initialize') || targetIndex !== args.lastIndexOf('--registered-commit'))) throw Error('Choose one registered commit per verification');
  const requestedCommit = targetIndex >= 0 ? args[targetIndex + 1] || '' : null;
  if (args.some(arg => arg.startsWith('--registered-list='))) throw Error('Use --registered-list followed by a file');
  const list = args.indexOf('--registered-list');
  if (list >= 0 && (args.includes('--initialize') || targetIndex >= 0 || list !== args.lastIndexOf('--registered-list')))
    throw Error('Choose one registered list without other targets');
  if (list >= 0 && (!args[list + 1] || args[list + 1].startsWith('--'))) throw Error('Missing registered list file');
  const requestedCommits = list < 0 ? null : fs.readFileSync(args[list + 1], 'utf8').trim().split(/\s+/);
  const waitForRoom = args.includes('--wait-for-room');
  if (waitForRoom && requestedCommit === null) throw Error('--wait-for-room requires --registered-commit. A list always waits for room.');
  const idleOnly = args.includes('--idle-only');
  const at = args.indexOf('--catch-up');
  const interval = at < 0 ? null : [args[at + 1], args[at + 2]];
  if (interval && (!idleOnly || at !== args.lastIndexOf('--catch-up'))) throw Error('Use one catch-up interval with --idle-only');
  const promise = args.includes('--initialize') ? Promise.resolve(initialize(stateDir, args[args.indexOf('--initialize') + 1])) : tick(stateDir, { idleOnly, interval, requestedCommit, requestedCommits, waitForRoom, fullRunEveryMs: FULL_RUN_EVERY_MS });
  promise.then(summary => {
    if (summary.deferred) console.log(JSON.stringify(summary));
    if (requestedCommits !== null) process.exitCode = batchExit(summary.batch);
    if (requestedCommit !== null && summary.requested.status !== 'passed') process.exitCode = summary.requested.status === 'failed' ? 1 : 2;
  }).catch(error => { console.error(error.message); process.exitCode = requestedCommits === null ? 1 : 3; });
}
module.exports = { registerPending, idleRoom, scheduledWindow, batchExit, extendQueue, nextItem, advanceTurn, acquire, initialize, verify, tick, defaultState, sleptDuring, failureDisposition, failureText, due, resumeFinished, markCancelledRuns, republishFailures, diskWaitFor, browserProfileDiskFull, loadUnjudged, runPool, cpuMeter, roomForFirst, roomForAnother, calmGate, trimPassedRun, markUntouched, supersede, scheduleFullRun, publishNotRun, notRunText, NOT_RUN, FULL_RUN_EVERY_MS };
