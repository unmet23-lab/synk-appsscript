'use strict';

const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const {fs} = require('./write-guard.cjs');
const {problem} = require('./estimate-chat-rules.cjs');
const book = require('./estimate-shop-book.cjs');
const print = require('./estimate-shop-print.cjs');

const fields = ['op', 'revision', 'source', 'shop', 'account', 'memo', 'logo', 'confirmed'];
const amounts = ['count', 'letters', 'base', 'free', 'per', 'optionWon', 'letterWon', 'unitWon', 'totalWon'];
const maxExtras = require('./estimate-shop-math.cjs').options.length + 12; // 장부의 추가 옵션 상한
const imageTypes = ['png', 'jpg', 'jpeg'];

function exact(value, keys) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype &&
    Reflect.ownKeys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}

function textOK(value, max, memo = false) {
  if (typeof value !== 'string' || value.length > max || !value.isWellFormed()) return false;
  // Only the optional memo permits a line break, with at most two lines.
  const lines = value.split('\n');
  if (lines.length > (memo ? 2 : 1)) return false;
  return (value === '' || /[^\s\p{Default_Ignorable_Code_Point}\p{M}]/u.test(value)) &&
    !/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(lines.join(''));
}

function estimateOK(e) {
  if (!exact(e, ['flavor', 'size', 'extras', ...amounts]) || !textOK(e.flavor, 24) || !textOK(e.size, 24) ||
      !amounts.every(k => Number.isSafeInteger(e[k]))) return false;
  const rows = e.extras;
  if (!Array.isArray(rows) || rows.length > maxExtras || Reflect.ownKeys(rows).length !== rows.length + 1) return false;
  for (let i = 0; i < rows.length; i++) {
    if (!Object.hasOwn(rows, i) || !exact(rows[i], ['name', 'price']) ||
        !textOK(rows[i].name, 24) || !Number.isSafeInteger(rows[i].price)) return false;
  }
  return true;
}

function snapshot(x) {
  const sent = x.source === 'sent';
  if ((!sent && x.source !== 'preview') || !exact(x, fields.concat(sent ? ['id', 'seq'] : ['estimate'])) ||
      x.op !== 'quotePdf' || x.confirmed !== true || typeof x.logo !== 'boolean' ||
      !(x.revision === '0' || book.keyOK(x.revision)) || (sent && !book.keyOK(x.id)) ||
      !textOK(x.shop, 40) || !x.shop.trim() || !textOK(x.account, 80) || !textOK(x.memo, 160, true)) {
    throw problem('PDF_INPUT');
  }
  if (sent ? !Number.isSafeInteger(x.seq) || x.seq < 1 : !estimateOK(x.estimate)) throw problem('QUOTE');
  return structuredClone(x);
}

// 보낸 견적에는 당시 단가를 쓴다. 미리보기만 현재 장부에서 다시 계산한다.
function currentQuote(dir, x, valid) {
  if (!valid()) throw problem('AUTH_CHANGED');
  if (x.source === 'preview') {
    const {flavor, size, count, letters, extras} = x.estimate;
    const input = {op: 'calc', revision: x.revision, flavor, size, count, letters, extras: extras.map(e => e.name)};
    let view;
    try { view = book.shopBook(dir, input, valid); }
    catch (error) {
      if (['RATE', 'NO_PRICE', 'OPTION', 'VALUE'].includes(error?.code)) throw problem('QUOTE');
      throw error;
    }
    if (view.revision !== x.revision) throw problem('STALE');
    if (!isDeepStrictEqual(view.estimate, x.estimate)) throw problem('QUOTE');
    const quote = {number: null, pickup: '', estimate: view.estimate};
    return {view: {...view, estimate: null}, quote};
  }
  const view = book.shopBook(dir, {op: 'read'}, valid);
  if (view.revision !== x.revision) throw problem('STALE');
  if (view.cancelled.some(o => o.id === x.id)) throw problem('CANCELLED');
  const order = view.orders.find(o => o.id === x.id);
  if (!order) throw problem('NOT_FOUND');
  const {number, day, time} = order;
  const account = view.accounts.find(a => a.number === number);
  if (account?.stale !== false || account.last?.seq !== x.seq || account.last.voidAt !== null) throw problem('QUOTE');
  return {view, quote: {number, pickup: day + ' ' + time, estimate: account.last.estimate}};
}

function selectedPath(choice, save, output = 'pdf', allowed = imageTypes) {
  if (choice?.canceled === true) throw problem('PDF_CANCEL');
  const files = save ? [choice?.filePath] : choice?.filePaths;
  if (!Array.isArray(files) || files.length !== 1) throw new Error();
  const file = files[0];
  if (typeof file !== 'string' || !file.isWellFormed() || file.includes('\0') || !path.isAbsolute(file)) throw new Error();
  const windows = process.platform === 'win32';
  if (windows ? !/^[a-z]:[\\/]/i.test(file) : file.startsWith('//') || file.includes('\\')) throw new Error();
  const local = windows ? file.slice(2) : file;
  const device = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/i;
  if (local.includes(':') || local.split(/[\\/]/).some(part => device.test(part) || part === '..' || part === '.')) {
    throw new Error();
  }
  const ext = path.extname(file).slice(1).toLowerCase();
  if (save ? ext !== output : !allowed.includes(ext)) throw new Error();
  return file;
}

function logoBytes(file) {
  const before = fs.lstatSync(file);
  if (!before.isFile() || !before.size || before.size > 2 * 1024 * 1024) throw new Error();
  const same = s => s.isFile() && s.size === before.size && s.dev === before.dev && s.ino === before.ino;
  const {O_RDONLY, O_NOFOLLOW, O_NONBLOCK} = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | (O_NOFOLLOW || 0) | (O_NONBLOCK || 0));
  try {
    if (!same(fs.fstatSync(fd))) throw new Error();
    const bytes = Buffer.alloc(before.size);
    for (let at = 0; at < bytes.length;) {
      const n = fs.readSync(fd, bytes, at, bytes.length - at, at);
      if (!n) throw new Error();
      at += n;
    }
    if (!same(fs.fstatSync(fd)) || !same(fs.lstatSync(file))) throw new Error();
    return bytes;
  } finally { fs.closeSync(fd); }
}

const fits = (w, h, max = 4096) => Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= max && h <= max;
const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex');

// OCR과 달리 총 화소 수 제한은 두지 않는다. 디코더에 넘기기 전에 한 장의 끝까지 확인한다.
function singlePng(b, max) {
  if (b.length < 45 || !b.subarray(0, 8).equals(pngMagic) || b.readUInt32BE(8) !== 13 ||
      b.toString('latin1', 12, 16) !== 'IHDR' || !fits(b.readUInt32BE(16), b.readUInt32BE(20), max)) return false;
  let pixels = false;
  for (let i = 33; i + 12 <= b.length;) {
    const size = b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8);
    i += 12 + size;
    if (['IHDR', 'acTL', 'fcTL', 'fdAT'].includes(type)) return false;
    if (type === 'IDAT' && size) pixels = true;
    if (type === 'IEND') return pixels && !size && i === b.length;
  }
  return false;
}

function singleJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return false;
  let frame = false, scan = false;
  for (let i = 2; i + 1 < b.length;) {
    if (b[i++] !== 0xff) return false;
    while (b[i] === 0xff) i++;
    const marker = b[i++];
    if (marker === 0xd9) return frame && scan && i === b.length;
    if (scan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) {
      i = b.indexOf(0xff, i);
      if (i < 0) return false;
      continue;
    }
    if (!marker || marker === 0xd8 || marker === 0xdc || i + 2 > b.length) return false;
    const len = b.readUInt16BE(i);
    if (len < 2 || i + len > b.length) return false;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (frame || marker > 0xc2 || len < 11 || len !== 8 + 3 * b[i + 7] ||
          !fits(b.readUInt16BE(i + 5), b.readUInt16BE(i + 3))) return false;
      frame = true;
    }
    i += len;
    if (marker === 0xda) {
      if (!frame || len < 8) return false;
      scan = true;
      i = b.indexOf(0xff, i);
      if (i < 0) return false;
    }
  }
  return false;
}

function readLogo(file) {
  const bytes = logoBytes(file);
  if (!(path.extname(file).toLowerCase() === '.png' ? singlePng(bytes) : singleJpeg(bytes))) throw new Error();
  const {nativeImage} = require('electron');
  let image = nativeImage.createFromBuffer(bytes);
  const {width, height} = image.getSize();
  if (image.isEmpty() || !fits(width, height)) throw new Error();
  const scale = 512 / Math.max(width, height);
  if (scale < 1) {
    const scaled = n => Math.max(1, Math.round(n * scale));
    image = image.resize({width: scaled(width), height: scaled(height), quality: 'best'});
  }
  const size = image.getSize();
  if (image.isEmpty() || !fits(size.width, size.height, 512)) throw new Error();
  // 작은 PNG도 원본 인코딩과 메타데이터를 재사용하지 않도록 픽셀만 복사한다.
  const png = nativeImage.createFromBitmap(image.toBitmap(), size).toPNG();
  if (!singlePng(png, 512)) throw new Error();
  return 'data:image/png;base64,' + png.toString('base64');
}

function checkPdf(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 8 * 1024 * 1024 || bytes.toString('latin1', 0, 5) !== '%PDF-') throw new Error();
  const body = bytes.toString('latin1');
  const page = /\/Type\s*\/Page\b/g;
  if (!/%%EOF\s*$/.test(body) || !page.test(body) || page.test(body)) throw new Error();
}

function writeNew(file, bytes) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
  } catch (error) {
    // A failed write can leave a readable fragment. Clear only our new file
    // through its open handle, never a path another program may have replaced.
    try { fs.ftruncateSync(fd, 0); } catch {}
    throw error;
  } finally { fs.closeSync(fd); }
}

async function quotePdf(dir, input, valid, {dialog, parent, signal}) {
  const auth = () => { if (!valid() || signal?.aborted) throw problem('AUTH_CHANGED'); };
  let failure = 'PDF_INPUT';
  try {
    auth();
    const x = snapshot(input);
    failure = 'STORE';
    const {quote, view: {today}} = currentQuote(dir, x, valid);
    const recheck = () => {
      const stage = failure;
      failure = 'STORE';
      const latest = currentQuote(dir, x, valid);
      failure = stage;
      if (latest.view.today !== today) throw problem('STALE');
      if (!isDeepStrictEqual(quote, latest.quote)) throw problem('QUOTE');
      return latest.view;
    };
    failure = 'PDF_SAVE';
    dialog ||= require('electron').dialog;
    let logo = '';
    if (x.logo) {
      failure = 'PDF_LOGO';
      auth();
      const choice = await dialog.showOpenDialog(parent, {
        properties: ['openFile'], filters: [{name: 'PNG/JPG 이미지', extensions: [...imageTypes]}]
      });
      auth();
      const file = selectedPath(choice, false);
      recheck();
      logo = readLogo(file);
    }
    failure = 'PDF_SAVE';
    auth();
    const {shop, account, memo} = x;
    const bytes = await print.renderPdf({shop, account, memo, logo, date: today, ...quote}, signal);
    auth();
    checkPdf(bytes);
    recheck();
    const choice = await dialog.showSaveDialog(parent, {
      defaultPath: 'estimate.pdf', filters: [{name: 'PDF 파일', extensions: ['pdf']}]
    });
    auth();
    const file = selectedPath(choice, true);
    // 저장창을 닫은 뒤 장부와 세대를 다시 대조하고, 파일을 닫을 때까지 제어를 넘기지 않는다.
    const view = recheck();
    auth();
    writeNew(file, bytes);
    return view;
  } catch (error) {
    auth();
    const codes = ['AUTH_CHANGED', 'STALE', 'QUOTE', 'CANCELLED', 'NOT_FOUND', 'PDF_CANCEL', 'PDF_INPUT'];
    throw problem(codes.includes(error?.code) ? error.code : failure);
  }
}

async function confirmFile(dir, input, valid, {dialog, parent, signal}, matches) {
  const auth = () => { if (!valid() || signal?.aborted) throw problem('AUTH_CHANGED'); };
  auth();
  if (!exact(input, ['op','revision','id','seq','fields','format','confirmed']) ||
      input.op !== 'confirmFile' || input.confirmed !== true || !['png','pdf'].includes(input.format)) {
    throw problem('PDF_INPUT');
  }
  const x = structuredClone(input);
  const current = () => {
    auth();
    const view = book.shopBook(dir, {op:'read'}, valid);
    const sheet = require('./estimate-shop-confirm.cjs').sheet(view, x);
    if (!matches(x, sheet)) throw problem('STALE');
    return {view, sheet};
  };
  const {sheet} = current();
  const format = x.format;
  try {
    const bytes = await print.renderConfirmation(sheet, format, signal);
    auth();
    if (format === 'pdf') checkPdf(bytes);
    else if (!Buffer.isBuffer(bytes) || bytes.length > 16*1024*1024 || !singlePng(bytes, 8192)) throw problem('PDF_SAVE');
    current();
    dialog ||= require('electron').dialog;
    const choice = await dialog.showSaveDialog(parent, {
      defaultPath: 'order-' + sheet.number + '.' + format,
      filters: [{name: format.toUpperCase(), extensions: [format]}]
    });
    auth();
    const file = selectedPath(choice, true, format);
    const {view} = current();
    auth();
    writeNew(file, bytes);
    return view;
  } catch (err) {
    auth();
    if (['STALE','QUOTE','CANCELLED','NOT_FOUND','PDF_CANCEL','PDF_INPUT','AUTH_CHANGED'].includes(err?.code)) throw err;
    throw problem('PDF_SAVE');
  }
}

module.exports = {quotePdf, confirmFile, selectedPath, readLogo, writeNew};
