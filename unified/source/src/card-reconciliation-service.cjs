'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const MAX_FILES = 64;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_ROWS = 20000;
const PUBLIC_CODES = new Set(['CARD_READ', 'CARD_FORMAT', 'CARD_LIMIT', 'CARD_INVALID_ROWS', 'CARD_TIMEOUT', 'CARD_LOCAL_UNAVAILABLE']);
const fail = code => Object.assign(new Error(code), { code });

function localFile(file, platform = process.platform) {
  if (typeof file !== 'string' || /[\x00-\x1f]/.test(file) || /^[\\/]{2}/.test(file)) return false;
  if (platform !== 'win32') return file.startsWith('/') && !/^\/(?:dev|proc|sys)(?:\/|$)/.test(file);
  if (!/^[A-Z]:[\\/]/i.test(file) || file.slice(2).includes(':')) return false;
  return !file.slice(3).split(/[\\/]/).some(part =>
    /^(?:CON|NUL|PRN|AUX|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:[. ]|$)/i.test(part));
}

const darwinVolumeQuery = `ObjC.import('Foundation');
function run() {
  const file = $.NSProcessInfo.processInfo.environment.objectForKey('SOLIO_VOLUME_PATH');
  const url = $.NSURL.fileURLWithPath(file);
  const value = Ref();
  if (!url.getResourceValueForKeyError(value, $.NSURLVolumeIsLocalKey, null)) return 'unknown';
  return Number(ObjC.unwrap(value[0])) === 1 ? 'local' : 'remote';
}`;
let windowsVolume;
function nativeVolume() {
  if (windowsVolume) return windowsVolume;
  try {
    const {cardDriveType, cardLocalFile} = require('./platform-tray-memory.cjs').loadNative();
    if (typeof cardDriveType === 'function' && typeof cardLocalFile === 'function') {
      windowsVolume = {cardDriveType, cardLocalFile};
      return windowsVolume;
    }
  } catch { /* The host's module policy and the packaged hash must both allow this module. */ }
  throw fail('CARD_LOCAL_UNAVAILABLE');
}

function ensureVolumeSupport() {
  if (process.platform === 'win32') nativeVolume();
}

function darwinQuery(script, options, spawn = require('node:child_process').spawnSync) {
  const args = ['-l','JavaScript','-e',script];
  const config = {encoding:'utf8', maxBuffer:4096, timeout:5000, ...options};
  let result = spawn('/usr/bin/osascript', args, config);
  // The deadline covers startup and the query. Retry once on timeout (5s + 10s), never on a denial or remote result.
  if (result.error?.code === 'ETIMEDOUT') result = spawn('/usr/bin/osascript', args, {...config, timeout:10000});
  if (result.status !== 0 || result.error) throw fail('CARD_READ');
  return result.stdout.replace(/\n$/, '');
}

function systemVolumeQuery(platform, file) {
  if (platform === 'win32') return String(nativeVolume().cardDriveType(file));
  return darwinQuery(darwinVolumeQuery, {env:{SOLIO_VOLUME_PATH:file}, stdio:['ignore','pipe','ignore']});
}

const localLinuxTypes = [0xef53, 0x01021994, 0x794c7630, 0x9123683e, 0x58465342, 0x2fc12fc1, 0x4d44, 0x2011bab0];

function createLocalVolumeCheck(platform = process.platform, query = systemVolumeQuery) {
  const driveTypes = new Map();
  return async file => {
    if (!localFile(file, platform)) throw fail('CARD_READ');
    if (platform === 'win32') {
      const drive = path.win32.parse(file).root.toUpperCase().replaceAll('/', '\\');
      if (!driveTypes.has(drive)) driveTypes.set(drive, query(platform, drive));
      // DriveType.Removable, Fixed, CDRom and Ram are local media.
      if (!['2','3','5','6'].includes(driveTypes.get(drive))) throw fail('CARD_READ');
    } else if (platform === 'darwin') {
      if (query(platform, file) !== 'local') throw fail('CARD_READ');
    } else if (platform === 'linux') {
      // Known local filesystems for the Linux development runtime. Unknown mounts fail closed.
      if (!localLinuxTypes.includes((await fs.statfs(file)).type >>> 0)) throw fail('CARD_READ');
    } else throw fail('CARD_READ');
  };
}

// Darwin attrlist uses five 32-bit attribute groups. ATTR_VOL_INFO selects the
// volume of the opened vnode and ATTR_VOL_MOUNTFLAGS requests its uint32 flags.
const darwinAttributes = Buffer.alloc(24);
darwinAttributes.writeUInt16LE(5, 0);
darwinAttributes.writeUInt32LE(0x80004000, 8);
const darwinHandleQuery = `ObjC.import('Foundation');
ObjC.bindFunction('fgetattrlist', ['int', ['int', 'void *', 'void *', 'unsigned long', 'unsigned long']]);
function run() {
  const attr = $.NSMutableData.alloc.initWithBase64EncodedStringOptions('${darwinAttributes.toString('base64')}', 0);
  const result = $.NSMutableData.dataWithLength(8);
  if ($.fgetattrlist(3, attr.mutableBytes, result.mutableBytes, 8, 0) !== 0) return 'unknown';
  return ObjC.unwrap(result.base64EncodedStringWithOptions(0));
}`;

function queryOpenVolume(platform, fd, spawn) {
  if (platform === 'win32') return nativeVolume().cardLocalFile(fd) === 1;
  if (platform !== 'darwin') return false;
  // FD 3 refers to the file already opened by the worker.
  const value = darwinQuery(darwinHandleQuery, {stdio:['ignore','pipe','ignore',fd]}, spawn);
  const flags = Buffer.from(value, 'base64');
  return flags.length === 8 && flags.toString('base64') === value &&
    flags.readUInt32LE(0) === 8 && Boolean(flags.readUInt32LE(4) & 0x1000);
}

async function checkOpenVolume(handle) {
  if (process.platform === 'linux') {
    const type = (await fs.statfs('/proc/self/fd/' + handle.fd)).type >>> 0;
    if (localLinuxTypes.includes(type)) return;
  } else if (['win32','darwin'].includes(process.platform) && queryOpenVolume(process.platform, handle.fd)) return;
  throw fail('CARD_READ');
}

async function readSelectedFile(file, checkVolume, checkHandle = checkOpenVolume, files = fs) {
  await checkVolume(file);
  const resolved = await files.realpath(file);
  if (file !== resolved) await checkVolume(resolved);
  const selected = await files.stat(resolved, {bigint:true});
  if (!selected.isFile()) throw fail('CARD_READ');
  const { O_RDONLY, O_NONBLOCK, O_NOFOLLOW } = require('node:fs').constants;
  const flags = process.platform === 'win32' ? O_RDONLY : O_RDONLY | O_NONBLOCK | O_NOFOLLOW;
  const handle = await files.open(resolved, flags);
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || selected.dev !== before.dev || selected.ino !== before.ino) throw fail('CARD_READ');
    await checkHandle(handle);
    if (before.size > BigInt(MAX_BYTES)) throw fail('CARD_LIMIT');
    const bytes = Buffer.alloc(Number(before.size));
    let offset = 0;
    while (offset < bytes.length) {
      const read = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!read.bytesRead) throw fail('CARD_READ');
      offset += read.bytesRead;
    }
    const after = await handle.stat({ bigint: true });
    if (before.size !== after.size || before.mtimeNs !== after.mtimeNs) throw fail('CARD_READ');
    return bytes;
  } finally {
    await handle.close();
  }
}

function initial() {
  return { ok: true, statementFiles: 0, receiptFiles: 0, statementRows: 0, receiptRows: 0, pending: 0, invalid: 0, report: null };
}

// Paths come only from Electron's file picker. Parsed rows and paths never leave the main process and its worker.
async function processCardTask(job, { parseCardFile, reconcile, checkVolume = createLocalVolumeCheck(), read = file => readSelectedFile(file, checkVolume), onFileLoaded }) {
  const records = new Map(job.records);
  const keyFor = (role, file) => JSON.stringify([role, file]);
  const newPaths = [...new Set(job.paths ?? [])];
  const newCount = newPaths.filter(file => !records.has(keyFor(job.role, file))).length;
  if (records.size + newCount > MAX_FILES) throw fail('CARD_LIMIT');
  const parseKey = (role, format, hash) => JSON.stringify([role, format, hash]);
  const contentByRole = new Map([...records.values()].map(record => [parseKey(record.role, record.format, record.hash), record]));
  for (const file of newPaths) records.delete(keyFor(job.role, file));
  for (const file of newPaths) {
    const bytes = await read(file);
    if (bytes.length > MAX_BYTES) throw fail('CARD_LIMIT');
    const hash = createHash('sha256').update(bytes).digest('hex');
    const format = path.extname(file).toLowerCase();
    const contentKey = parseKey(job.role, format, hash);
    let record = contentByRole.get(contentKey);
    if (!record) {
      const parsed = await parseCardFile({ name: path.basename(file), bytes, role: job.role });
      if (parsed.invalid) throw fail('CARD_INVALID_ROWS');
      record = { role: job.role, format, hash, size: bytes.length, rows: parsed.rows, pending: parsed.pending };
      contentByRole.set(contentKey, record);
    }
    records.set(keyFor(job.role, file), record);
    // Bound each batch while loading as well as after replacing previously selected files.
    let count = 0, size = 0;
    for (const value of new Set(records.values())) {
      count += value.rows.length + value.pending;
      size += value.size;
    }
    if (count > MAX_ROWS || size > MAX_TOTAL_BYTES) throw fail('CARD_LIMIT');
    onFileLoaded?.();
  }
  const state = initial();
  const statements = [], receipts = [];
  for (const record of new Set(records.values())) {
    if (record.role === 'statement') {
      state.statementFiles++;
      statements.push(...record.rows);
    } else {
      state.receiptFiles++;
      receipts.push(...record.rows);
    }
    state.pending += record.pending;
  }
  state.statementRows = statements.length;
  state.receiptRows = receipts.length;
  if (records.size) state.report = reconcile([], statements, receipts, {showReceiptMerchant:true, customerEvidence:true});
  return { records: [...records], state };
}

if (!isMainThread && workerData?.cardReconciliation) {
  Promise.resolve().then(() => processCardTask(workerData.job, {
    parseCardFile: require('./card-statement-input.cjs').parseCardFile,
    reconcile: require('./card-reconcile.cjs').reconcile,
    onFileLoaded: () => parentPort.postMessage({fileLoaded:true})
  })).then(result => parentPort.postMessage({ result }), error => {
    parentPort.postMessage({ code: PUBLIC_CODES.has(error?.code) ? error.code : 'CARD_READ' });
  });
}

function background(job, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(fail('AUTH_CHANGED'));
    const worker = new Worker(__filename, {
      workerData: { cardReconciliation: true, job }, resourceLimits: { maxOldGenerationSizeMb: 256 }
    });
    let ended = false;
    function finish(error, value) {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(value);
    }
    function stop(code) {
      finish(fail(code));
      void worker.terminate().catch(() => {});
    }
    const abort = () => stop('AUTH_CHANGED');
    const timer = setTimeout(() => stop('CARD_TIMEOUT'), 45000);
    signal.addEventListener('abort', abort, { once: true });
    let filesLeft = (job.paths ?? []).length;
    worker.on('message', packet => {
      if (packet?.fileLoaded && filesLeft > 0 && !ended) {
        filesLeft--;
        timer.refresh();
        return;
      }
      if (packet?.result) finish(null, packet.result);
      else finish(fail(PUBLIC_CODES.has(packet?.code) ? packet.code : 'CARD_READ'));
    });
    worker.once('error', () => finish(fail('CARD_READ')));
    worker.once('exit', () => finish(fail('CARD_READ')));
  });
}

function createCardReconciliation({ getBinding, getRenewingBinding = () => null, pick, run = background, ensureAvailable = ensureVolumeSupport }) {
  let session = null;

  function discard() {
    if (session) session.active?.abort();
    session = null;
  }
  function sync() {
    const binding = getBinding();
    if (!binding?.owner || !binding.generation) {
      const renewal = getRenewingBinding();
      // Keep completed selections for this verified login while its token renews.
      // A renewal alone cannot authorize an operation or return report contents.
      if (session && renewal?.owner === session.owner && renewal.generation === session.generation) session.active?.abort('AUTH_RENEWING');
      else discard();
      return null;
    }
    if (!session || session.owner !== binding.owner || session.generation !== binding.generation) {
      discard();
      session = { ...binding, active: null, records: [], state: initial() };
    }
    return session;
  }
  async function request(action, owner, role, isCurrent) {
    if (!isCurrent()) return { ok: false, code: 'AUTH_CHANGED' };
    const current = sync();
    if (!current) {
      const renewal = getRenewingBinding();
      const renewing = typeof owner === 'string' && owner && renewal?.owner === owner && renewal.generation;
      return { ok: false, code: renewing ? 'AUTH_RENEWING' : 'SIGN_IN_REQUIRED' };
    }
    if (typeof owner !== 'string' || !owner || current.owner !== owner) return { ok: false, code: 'AUTH_CHANGED' };
    if (action === 'status') return current.state;
    if (action === 'clear') {
      discard();
      return sync()?.state ?? { ok: false, code: 'AUTH_CHANGED' };
    }
    if (action !== 'compare' && (action !== 'select' || !['statement', 'receipt'].includes(role))) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    if (current.active) return { ok: false, code: 'CARD_BUSY' };
    const operation = new AbortController();
    current.active = operation;
    const valid = () => sync() === current && !operation.signal.aborted && isCurrent();
    const interrupted = () => ({ok:false,code:session === current && isCurrent() &&
      operation.signal.reason === 'AUTH_RENEWING' ? 'AUTH_RENEWING' : 'AUTH_CHANGED'});
    try {
      let paths = [];
      if (action === 'select') {
        ensureAvailable();
        const result = await pick(role);
        if (!valid()) return interrupted();
        if (result.canceled || !result.filePaths?.length) return { ...current.state, canceled: true };
        paths = result.filePaths;
        if (paths.some(file => !localFile(file))) return { ok: false, code: 'CARD_READ' };
        if (paths.length > MAX_FILES) return { ok: false, code: 'CARD_LIMIT' };
      } else if (!current.records.length) return current.state;
      const result = await run({ records: current.records, paths, role }, operation.signal);
      if (!valid()) return interrupted();
      current.records = result.records;
      current.state = result.state;
      return current.state;
    } catch (error) {
      if (!valid()) return interrupted();
      return { ok: false, code: PUBLIC_CODES.has(error?.code) ? error.code : 'CARD_READ' };
    } finally {
      if (current.active === operation) current.active = null;
    }
  }
  return { request, sync, discard };
}

module.exports = { createCardReconciliation, processCardTask, createLocalVolumeCheck, readSelectedFile, queryOpenVolume };
