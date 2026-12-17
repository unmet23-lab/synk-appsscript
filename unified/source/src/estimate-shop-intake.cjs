'use strict';
// Workbooks never cross an account boundary or hold the ledger transaction open.
// A worker is disposable. Its only reply is a bounded collection of proposed prices.
const {Worker, parentPort, workerData, isMainThread} = require('node:worker_threads');
const {problem, shape} = require('./estimate-chat-rules.cjs');

if (!isMainThread && workerData?.solioPriceSheet === 1) {
  try {
    const {parsePriceSheet} = require('./estimate-shop-import.cjs');
    parentPort.postMessage(parsePriceSheet(workerData.source));
  } catch {
    parentPort.postMessage(null);
  }
}

function sourceOK(source) {
  const k = source?.kind;
  if ((k === 'xlsx' || k === 'csv') && shape(source, ['kind','bytes'])) {
    const {bytes} = source;
    const limit = k === 'xlsx' ? 4194304 : 262144;
    return bytes instanceof Uint8Array && bytes.byteLength > 0 && bytes.byteLength <= limit &&
      bytes.buffer instanceof ArrayBuffer && bytes.buffer.byteLength <= limit;
  }
  return (k === 'ocr' || k === 'text') && shape(source, ['kind','text']) &&
    typeof source.text === 'string' && source.text.length > 0 && source.text.length <= 262144 &&
    (k === 'ocr' ? source.text.length <= 6000 : Buffer.byteLength(source.text) <= 262144);
}

function readPrices(source, signal) {
  if (!sourceOK(source)) throw problem('VALUE');
  if (signal?.aborted) throw problem('AUTH_CHANGED');
  return new Promise((resolve,reject) => {
    let worker;
    try {
      worker = new Worker(__filename, {
        workerData: {solioPriceSheet: 1, source},
        resourceLimits: {maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16},
        execArgv: []
      });
    } catch { reject(problem('VALUE')); return; }
    let closed = false;
    const stop = () => finish(null, 'AUTH_CHANGED');
    const timer = setTimeout(() => finish(null), 10000);
    function finish(data, code = 'VALUE') {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort',stop);
      worker.terminate().catch(() => {});
      if (data && Array.isArray(data.rows) && data.rows.length > 0 && data.rows.length <= 100) resolve(data);
      else reject(problem(code));
    }
    signal?.addEventListener('abort', stop, {once:true});
    worker.once('message', data => finish(data));
    worker.once('error', () => finish(null));
    worker.once('exit', () => finish(null));
  });
}

// Only canonical, supported labels survive. No arbitrary cell text, file name,
// or OCR transcript is retained in the returned preview or written to disk.
function canonical(row, allowed) {
  if (!shape(row, ['line','flavor','size','base','extras']) ||
      !Number.isSafeInteger(row.line) || row.line < 1 ||
      ![row.flavor,row.size].every(s => typeof s === 'string' && s.length <= 80) ||
      !Number.isSafeInteger(row.base) || row.base < 0 || row.base > 100000000 ||
      !Array.isArray(row.extras) || row.extras.length > 16 ||
      Reflect.ownKeys(row.extras).length !== row.extras.length + 1) return null;
  const compact = s => s.replace(/[ \t]/g, '');
  const full = compact(row.flavor);
  const shortened = full.replace(/케이크$/u, '');
  // Web starter names describe the item, not an additional custom flavour.
  const flavor = full.endsWith('케이크') && allowed('menu',shortened,true) ? shortened : full;
  const size = compact(row.size) || '기본';
  if (!allowed('menu',flavor) || !allowed('size',size)) return null;
  const extras = [];
  for (const item of row.extras) {
    if (!shape(item, ['name','price']) || typeof item.name !== 'string' || item.name.length > 80 ||
        !Number.isSafeInteger(item.price) || item.price < 0 || item.price > 10000000) return null;
    const raw = compact(item.name);
    const name = raw === '초추가' ? '초 추가' : raw === '과일추가' ? '과일 추가' : raw;
    if (!allowed('addon',name) || extras.some(e => e.name === name)) return null;
    extras.push({name, price:item.price});
  }
  return {line:row.line, flavor, size, base:row.base, extras};
}
const key = row => row.flavor + '\t' + row.size;
function preview(parsed, data, allowed, checkRate) {
  const normalized = parsed.rows.map(row => canonical(row,allowed));
  const counts = new Map();
  for (const row of normalized) if (row) counts.set(key(row), (counts.get(key(row)) || 0)+1);
  for (const row of data.catalog) counts.set(key(row), 0);
  const menus = new Set(data.menus || []), addons = new Set(data.addons || []);
  // Offer a subset that can actually be registered together. An unsupported or
  // excluded line must not consume a label slot needed by a later line.
  const rows = normalized.filter(row => {
    if (!row || counts.get(key(row)) !== 1) return false;
    const newName = !allowed('menu',row.flavor,true) && !menus.has(row.flavor);
    const more = row.extras.filter(e=>!allowed('addon',e.name,true) && !addons.has(e.name));
    if (menus.size + Number(newName) > 100 || addons.size + more.length > 12) return false;
    if (checkRate && !checkRate(row)) return false;
    if (newName) menus.add(row.flavor);
    for (const e of more) addons.add(e.name);
    return true;
  });
  return {rows, skipped:parsed.skipped + normalized.length - rows.length};
}

function selected(saved, x) {
  if (!saved || x?.revision !== saved.revision || x.checked !== true ||
      !Array.isArray(x.rows) || !x.rows.length || x.rows.length > saved.rows.length ||
      Reflect.ownKeys(x.rows).length !== x.rows.length + 1) return false;
  const {isDeepStrictEqual} = require('node:util');
  const rows = new Map(saved.rows.map(r => [r.line,r]));
  for (const candidate of x.rows) {
    if (!rows.has(candidate?.line) || !isDeepStrictEqual(rows.get(candidate.line),candidate)) return false;
    rows.delete(candidate.line);
  }
  return true;
}

module.exports = {readPrices, preview, selected};
