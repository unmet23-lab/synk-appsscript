import fs from 'node:fs';
import os from 'node:os';
import { dirname, join, relative } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual, types } from 'node:util';
import { main } from '../책코드.mjs';
import { cutLine, draftFor, normalizeOrder, parseIssued, seatBook } from './주문코드초안.mjs';
import { discardDraft } from './크몽화면.mjs';

const name = 'AI_작업폴더_11종_개정1.3.zip';
const digest = '10bc4bf63e8d2bbbf49afc8072352b72d38889c155b84076f2d286b90de8f123';
const codesPath = '/api/admin/book-orders/reader-codes';
const terms = { channel: 'kmong', bookId: 'ai-manual-v1', weeks: 52, perkDays: 30 };
const prices = { STANDARD: 59000, DELUXE: 99000, PREMIUM: 199000 };
const check = ok => { if (!ok) throw Error('확인 필요'); };
const text = v => typeof v === 'string';
const id = v => text(v) && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(v) && !/^(unknown|null|undefined|none|pending|na|tbd)$/i.test(v);

// 허용한 데이터 속성만 복사한다. 화면이 같은 객체를 고쳐 돌려줘도 이전 값은 변하지 않는다.
function exact(raw, shape) {
  check(raw && typeof raw === 'object' && !types.isProxy(raw) && [Object.prototype, null].includes(Object.getPrototypeOf(raw)));
  check(Reflect.ownKeys(raw).length === Object.keys(shape).length);
  const out = {};
  for (const [key, rule] of Object.entries(shape)) {
    const d = Object.getOwnPropertyDescriptor(raw, key);
    check(d?.enumerable && Object.hasOwn(d, 'value') && (typeof rule === 'function' ? rule(d.value) : d.value === rule));
    out[key] = d.value;
  }
  return Object.freeze(out);
}

function order(orderId) {
  check(id(orderId) && /\d/.test(orderId));
  const { key } = normalizeOrder({ channel: 'kmong', orderId, productId: '899460' }) ?? {};
  check(key);
  return key.replace(':', '-');
}

function evidence(raw, now) {
  const pair = exact(raw, { sale: Boolean, chat: Boolean });
  const sale = exact(pair.sale, { seller: '싱크펄스', productId: '899460', orderId: id, buyerId: id, status: 'paid',
    paidAt: text, plan: v => text(v) && Object.hasOwn(prices, v), price: Number.isSafeInteger, quantity: 1, clear: true, weeks: 52, lang: 'ko' });
  const { seller, productId, orderId, buyerId, paidAt } = sale;
  const chat = exact(pair.chat, { seller, productId, orderId, buyerId, roomId: id, unsent: true, clear: true });
  check(sale.price === prices[sale.plan] && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/.test(paidAt));
  const time = Date.parse(paidAt);
  check(time > Date.parse('2026-12-23T22:40:00+09:00') && time <= now &&
    new Date(time + 9 * 3600000).toISOString() === paidAt.slice(0, 19) + '.000Z');
  return Object.freeze({ sale, chat });
}

async function issue(ws, sale, seat) {
  let issued;
  const lines = [];
  // 책코드의 출력에는 없는 발급 속성도 같은 연결에서 원 응답으로 확인한다.
  const post = async (path, body) => {
    check(!issued && path === codesPath && isDeepStrictEqual(body, { ...terms, order: sale.orderId }));
    issued = exact(await ws.post(path, body), { version: 1, ...terms, codeId: text, accessCode: text,
      createdAt: v => text(v) && new Date(v).toISOString() === v, duplicate: v => typeof v === 'boolean' });
    return issued;
  };
  await main(['발급', '--판매처', 'kmong', '--주문', sale.orderId, '--주', '52', '--언어', 'ko'],
    { log: line => lines.push(line), connect: () => ({ post }) });
  const draft = draftFor(parseIssued(lines.join('\n'), sale), { plans: [sale.plan], seat });
  const [message, memo, extra] = draft.split('\n\n' + cutLine + '\n');
  check(message && memo && extra === undefined && !message.includes(cutLine));
  const available = async () => {
    const { codes } = exact(await ws.get(codesPath), { version: 1, codes: Array.isArray });
    check(!types.isProxy(codes) && Object.getPrototypeOf(codes) === Array.prototype && Reflect.ownKeys(codes).length === codes.length + 1);
    let found = 0;
    for (let i = 0; i < codes.length; i++) {
      const row = Object.getOwnPropertyDescriptor(codes, i)?.value;
      check(row && !types.isProxy(row) && text(Object.getOwnPropertyDescriptor(row, 'codeId')?.value));
      if (row.codeId !== issued.codeId) continue;
      exact(row, { ...terms, codeId: issued.codeId, code: 'SYNK-****-' + issued.accessCode.slice(-4), status: 'available',
        hasOrder: true, createdAt: issued.createdAt, startedAt: null, updatesUntil: null, claimedAt: null, revokedAt: null, note: '' });
      found++;
    }
    check(found === 1);
  };
  return { message, available };
}

const stat = path => fs.lstatSync(path, { throwIfNoEntry: false });
function directory(path, create = false) {
  if (dirname(path) !== path) directory(dirname(path), create);
  if (create && !stat(path)) fs.mkdirSync(path, { mode: 0o700 });
  const info = stat(path);
  check(info?.isDirectory() && !info.isSymbolicLink() && relative(path, fs.realpathSync.native(path)) === '');
}
function read(path) {
  directory(dirname(path));
  const info = stat(path);
  check(info?.isFile() && info.nlink === 1);
  return fs.readFileSync(path);
}
function write(path, data) {
  directory(dirname(path));
  fs.writeFileSync(path, data, { flag: 'wx', mode: 0o600, flush: true });
}
const hold = (reason = '확인 필요', ref) => ({ status: 'hold', reason, ...(ref ? { ref } : {}) });
const ready = () => ({ status: 'ready', reason: '준비 완료' });

// 운영 진입점에는 경로, 시계, 연결이나 지문을 바꾸는 인자가 없다.
function engine(home, sha, now, connect) {
  const root = join(home, 'AppData/Local/synk/book-orders/kmong-delivery-v1');
  const source = join(home, 'Documents/SYNK-보관함/도서/01_바이브코딩매뉴얼_판매준비/04_자체결제', name);
  const marker = root + '.initialized', seal = join(root, 'ready');
  function initialize() {
    try {
      directory(dirname(root), true);
      check(!stat(root));
      const token = randomUUID();
      write(marker, token);
      fs.mkdirSync(root, { mode: 0o700 });
      write(seal, token);
      return ready();
    } catch { return hold(); }
  }
  function ledger() {
    const token = read(marker).toString();
    check(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(token) && read(seal).toString() === token);
    return token;
  }
  function zip(path) {
    const bytes = read(path);
    check(createHash('sha256').update(bytes).digest('hex') === sha);
    return bytes;
  }
  function preflight() {
    try { ledger(); zip(source); return ready(); } catch { return hold(); }
  }
  function record(orderId) {
    const key = order(orderId), folder = join(root, key), token = ledger() + '/' + key;
    return { folder, token, ref: key.slice(0, 14), claim: folder + '.claim', file: join(folder, name), sent: join(folder, 'sent') };
  }
  function claimed(r) {
    check(r.token.startsWith(ledger() + '/') && read(r.claim).toString() === r.token);
    zip(r.file);
  }
  function lookup(orderId) {
    let r;
    try {
      r = record(orderId);
      if (!stat(r.claim) && !stat(r.folder)) return { status: 'new', reason: '새 주문', ref: r.ref };
      claimed(r);
      check(read(r.sent).toString() === 'sent/' + r.token);
      return { status: 'duplicate', reason: '전달 완료', ref: r.ref };
    } catch { return hold('원장 확인', r?.ref); }
  }

  async function deliver(input) {
    let reason = '주문 확인', ref, prepared;
    try {
      const fn = v => typeof v === 'function';
      const ui = exact(input, { read: fn, stage: fn, inspect: fn, send: fn, receipt: fn });
      const first = evidence(await ui.read(), now()), { sale, chat } = first;
      const again = async () => check(isDeepStrictEqual(first, evidence(await ui.read(), now())));
      const state = lookup(sale.orderId);
      if (state.status !== 'new') return state;
      const r = record(sale.orderId);
      ref = r.ref;
      reason = '첨부 확인';
      const bytes = zip(source);
      // 199,000원 구성은 화면 공유를 여쭐 달을 선점보다 먼저 정한다. 자리 기록을 읽지 못하면 손대지 않고 다음 회차가 다시 본다.
      reason = '화면 공유 자리 확인';
      const today = new Date(now() + 9 * 3600000).toISOString().slice(0, 10);
      const seat = sale.plan === 'PREMIUM' ? seatBook(dirname(root)).seat(today, order(sale.orderId).replace('-', ':')) : undefined;
      reason = '선점 확인';
      write(r.claim, r.token);
      fs.mkdirSync(r.folder, { mode: 0o700 });
      write(r.file, bytes);
      claimed(r);
      reason = '코드 확인';
      const { message, available } = await issue(await connect(), sale, seat);
      await available();
      await again();
      reason = '작성창 확인';
      claimed(r);
      check(await ui.stage({ message, file: r.file }) === undefined);
      prepared = input;
      const expected = { message: v => text(v) && v.replaceAll('\r\n', '\n') === message, name, size: bytes.length, attachments: 1,
        roomId: chat.roomId, buyerId: sale.buyerId, orderId: sale.orderId };
      await available();
      await again();
      exact(await ui.inspect(), { ...expected, ready: true });
      await again();
      claimed(r);
      check(!stat(r.sent));
      reason = '발신 확인';
      check(await ui.send() === undefined);
      exact(await ui.receipt(), { ...expected, sent: true });
      claimed(r);
      write(r.sent, 'sent/' + r.token);
      return { status: 'sent', reason: '전달 완료' + (seat?.notice ? '. ' + seat.notice : ''), ref };
    } catch {
      if (prepared) await discardDraft(prepared);
      return hold(reason, ref);
    }
  }
  return { initialize, preflight, lookup, deliver };
}

const live = engine(os.homedir(), digest, Date.now, async () => {
  const { default: workspace } = await import('../작업실예약.js');
  return workspace.connect();
});
export function initialize() { return live.initialize(); }
export function preflight() { return live.preflight(); }
export function lookup(orderId) { return live.lookup(orderId); }
export async function deliver(ui) { return live.deliver(ui); }
