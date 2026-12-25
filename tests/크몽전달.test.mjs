import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { createUI } from '../tools/책자동화/크몽화면.mjs';

// 시험용 모듈 사본에서만 내부 생성자를 노출한다. 운영 모듈과 환경 변수는 건드리지 않는다.
const spec = new URL('../tools/책자동화/크몽전달.mjs?fake', import.meta.url).href;
const hook = registerHooks({ load(url, context, next) {
  const result = next(url, context);
  return url === spec ? { ...result, source: result.source + '\nexport { engine };' } : result;
} });
const { engine } = await import(spec);
hook.deregister();

const hash = v => createHash('sha256').update(v).digest('hex');
const orderId = 'Mock-17', buyerId = 'user_3', roomId = 'room5', key = 'kmong-' + hash(orderId.toUpperCase());
const accessCode = ['SYNK', 'MOCK', 'T3ST'].join('-'), name = 'AI_작업폴더_11종_개정1.3.zip';
function setup(t, init = true) {
  const home = fs.mkdtempSync(join(tmpdir(), 'kmong-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = join(home, 'AppData/Local/synk/book-orders/kmong-delivery-v1');
  const source = join(home, 'Documents/SYNK-보관함/도서/01_바이브코딩매뉴얼_판매준비/04_자체결제', name);
  fs.mkdirSync(dirname(source), { recursive: true });
  fs.writeFileSync(source, 'fake zip');
  const same = { seller: '싱크펄스', productId: '899460', orderId, buyerId, clear: true };
  const sale = { ...same, paidAt: '2026-12-23T22:40:01+09:00', status: 'paid', plan: 'STANDARD', price: 59000, quantity: 1, weeks: 52, lang: 'ko' };
  const chat = { ...same, roomId, unsent: true };
  const common = { codeId: 'rc_' + 'a'.repeat(24), createdAt: '2026-12-23T14:00:00.000Z', channel: 'kmong', bookId: 'ai-manual-v1', weeks: 52, perkDays: 30 };
  const row = { ...common, status: 'available', code: 'SYNK-****-T3ST', hasOrder: true, startedAt: null, claimedAt: null, updatesUntil: null, revokedAt: null, note: '' };
  const x = { home, root, source, sale, chat, row, posts: 0, gets: 0, clicks: 0 };
  const ws = {
    post(_, body) {
      x.posts++;
      assert.equal(body.order === orderId && x.lookup(body.order).status === 'hold', true);
      return { ...common, version: 1, accessCode, duplicate: sale.plan === 'DELUXE', ...x.issued };
    },
    get() { x.gets++; return { version: 1, codes: x.codes || [row] }; },
  };
  const ui = {
    read: () => ({ sale, chat }),
    stage({ message, file }) {
      x.file = file;
      x.proof = { message: message.replaceAll('\n', '\r\n'), name: basename(file), size: fs.statSync(file).size, attachments: 1, roomId, buyerId, orderId };
      x.change?.();
    },
    inspect() { x.onInspect?.(); return { ...x.proof, ready: true }; }, send() { x.clicks++; },
    receipt: () => ({ ...x.proof, sent: true }),
  };
  const open = () => engine(home, hash('fake zip'), () => Date.parse('2027-04-01T00:00Z'), () => ws);
  Object.assign(x, open(), { ui, open, run: () => x.deliver(ui) });
  if (init) assert.equal(x.initialize().status, 'ready');
  return x;
}

// 화면 안의 대조는 크몽화면 시험에서 실행한다. 여기서는 전달 중단 시 원래 UI로 정리하는지 본다.
function screen(x) {
  const mark = { css: '.mock' };
  const selectors = { orderPath: '/seller/test', chatPath: '/inboxes', salePanel: '#sale', panel: '#chat',
    editor: '#edit', file: '#file', send: '#send', sendText: '전송', previewOnly: true, seller: mark, productId: mark,
    orderId: mark, buyerId: mark, roomId: mark, attachment: mark, ready: { ...mark, value: '완료' } };
  const page = {
    setInputFiles(_, [path]) { x.file = path; },
    async evaluate(reader, arg) {
      if (!arg) return reader();
      if (arg.mode === 'empty') return !x.occupied;
      if (arg.mode === 'attached') return fs.statSync(x.file).size;
      if (arg.mode === 'fill') x.ui.stage({ file: x.file, message: arg.message });
      if (arg.mode === 'discard') x.proof.message = '';
      if (arg.mode === 'send') x.ui.send();
      return true;
    },
  };
  return createUI({ selectors, orderPage: { ...page }, chatPage: page, readSale: () => x.sale, readChat: () => x.chat,
    readComposer: x.ui.inspect, readReceipt: x.ui.receipt });
}

for (const [plan, price] of Object.entries({ STANDARD: 59000, DELUXE: 99000, PREMIUM: 199000 })) {
  test(plan + ' 공식 문단과 첨부만 한 번 전달하고 원장에는 해시만 남긴다', async t => {
    const x = setup(t);
    Object.assign(x.sale, { plan, price });
    assert.equal(x.preflight().status, 'ready');
    assert.equal(x.lookup(orderId).status, 'new');
    const result = await x.run();
    assert.deepEqual(result, { status: 'sent', reason: '전달 완료', ref: key.slice(0, 14) });
    const m = x.proof.message;
    assert.ok(m.includes('#k=' + accessCode) && m.includes('52주') && !/====|산 구성|함께 붙일 파일/.test(m));
    assert.equal(m.includes('질문 3회'), plan !== 'STANDARD');
    assert.equal(m.includes('화면 공유'), plan === 'PREMIUM');
    assert.equal(x.file, join(x.root, key, name));
    assert.equal(x.lookup(orderId.toLowerCase()).status, 'duplicate');
    assert.equal((await x.run()).status, 'duplicate');
    assert.deepEqual([x.posts, x.gets, x.clicks], [1, 2, 1]);
    for (const f of fs.readdirSync(x.root, { recursive: true })) {
      const path = join(x.root, f);
      if (fs.statSync(path).isFile()) assert.ok(![orderId, buyerId, roomId, accessCode, '매뉴얼'].some(s => (f + fs.readFileSync(path)).includes(s)));
    }
  });
}

test('화면 공유 다섯 자리가 차면 보낸 결과의 사유에 알리고, 여섯째 구매자께는 다음 달 날짜를 여쭙는다', async t => {
  for (const taken of [3, 4, 5]) {
    const x = setup(t), file = join(dirname(x.root), 'share-seats.json');
    Object.assign(x.sale, { plan: 'PREMIUM', price: 199000 });
    fs.writeFileSync(file, '[]');
    assert.deepEqual(await x.run(), { status: 'hold', reason: '화면 공유 자리 확인', ref: key.slice(0, 14) });
    assert.deepEqual([x.lookup(orderId).status, x.posts], ['new', 0]);
    const others = Object.fromEntries(Array.from({ length: taken }, (_, i) => ['kmong:' + hash('other' + i), '2027-04']));
    fs.writeFileSync(file, JSON.stringify(others));
    assert.deepEqual(await x.run(), { status: 'sent', ref: key.slice(0, 14),
      reason: '전달 완료' + (taken < 4 ? '' : '. 이번 달 화면 공유 다섯 자리가 찼습니다. 다음 빈자리는 5월입니다.') });
    assert.equal(x.proof.message.includes('5월 중에'), taken === 5);
    assert.ok(!x.proof.message.includes('다음 빈자리'));
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ...others, [key.replace('-', ':')]: taken === 5 ? '2027-05' : '2027-04' });
  }
});

test('불완전한 주문, 이력, 시각, 추가 속성과 접근자는 선점 전에 거절한다', async t => {
  const x = setup(t), sale = { ...x.sale }, chat = { ...x.chat };
  for (const patch of [{ seller: '타사' }, { productId: 899460 }, { price: 58000 }, { quantity: 2 }, { plan: 'standard' },
    { status: 'pending' }, { lang: 'en' }, { weeks: 12 }, { refunded: true }, { clear: 1 }, { orderId: 'ABC' }, { buyerId: '' },
    ...['2026-12-23T22:40:00+09:00', '2026-12-23T13:40:01Z', '2027-02-30T10:00:00+09:00', '2028-01-01T10:00:00+09:00'].map(paidAt => ({ paidAt }))]) {
    x.ui.read = () => ({ sale: { ...sale, ...patch }, chat: { ...chat, ...('orderId' in patch ? patch : {}) } });
    assert.equal((await x.run()).status, 'hold');
  }
  for (const patch of [{ buyerId: 'User_3' }, { orderId: 'MOCK-17' }, { unsent: false }, { roomId: null }]) {
    x.ui.read = () => ({ sale, chat: { ...chat, ...patch } });
    assert.equal((await x.run()).status, 'hold');
  }
  let read = false;
  x.ui.read = () => ({ sale: { ...sale, get buyerId() { read = true; return buyerId; } }, chat });
  assert.equal((await x.run()).status, 'hold');
  assert.deepEqual([read, x.posts, x.lookup(orderId).status], [false, 0, 'new']);
});

test('동시 실행과 재진입 중 한 건만 발급한다', async t => {
  const x = setup(t);
  const results = await Promise.all([x.run(), x.open().deliver(x.ui)]);
  assert.deepEqual(results.map(r => r.status).sort(), ['hold', 'sent']);
  assert.deepEqual([x.posts, x.clicks], [1, 1]);
});

test('첫 작성창 검사가 실패하면 선점과 코드 발급을 하지 않는다', async t => {
  const x = setup(t);
  x.occupied = true;
  assert.deepEqual(await x.deliver(screen(x)), { status: 'hold', reason: '주문 확인' });
  assert.deepEqual([x.lookup(orderId).status, x.posts, x.file, x.clicks], ['new', 0, undefined, 0]);
});

test('발급 후 보류하면 해당 화면의 미전송 본문만 비우고 클릭을 시도한 뒤에는 유지한다', async t => {
  for (const point of ['available', 'inspect', 'send']) {
    const x = setup(t);
    if (point === 'available') x.change = () => { x.row.status = 'opened'; };
    if (point === 'inspect') x.onInspect = () => { x.proof.size = null; };
    if (point === 'send') x.ui.send = () => { x.clicks++; throw Error(); };
    const ui = screen(x);
    assert.deepEqual(Object.keys(ui), ['read', 'stage', 'inspect', 'send', 'receipt']);
    const clicked = point === 'send';
    assert.deepEqual(await x.deliver(ui), { status: 'hold', reason: clicked ? '발신 확인' : '작성창 확인', ref: key.slice(0, 14) });
    assert.equal(x.proof.message === '', !clicked);
    assert.deepEqual([x.posts, x.clicks, fs.existsSync(x.file), x.lookup(orderId).status], [1, Number(clicked), true, 'hold']);
  }
});

test('변경된 화면, 사용된 코드, 첨부 교체와 잘못된 서버 증거를 차단한다', async t => {
  for (const change of [x => x.sale.paidAt = '2026-12-24T00:00:00+09:00', x => x.chat.roomId = 'room6',
    x => x.onInspect = () => { x.sale.status = 'refunded'; },
    x => x.row.status = 'opened', x => x.row.hasOrder = false, x => x.row.code = 'SYNK-****-XXXX', x => x.row.perkDays = 0,
    x => x.codes = [x.row, x.row], x => x.proof.size++, x => x.proof.message += ' ', x => x.proof.attachments++,
    x => fs.writeFileSync(x.file, 'bad data'), x => fs.rmSync(join(x.root, key + '.claim'))]) {
    const x = setup(t);
    x.change = () => change(x);
    assert.equal((await x.run()).status, 'hold');
    assert.deepEqual([x.gets, x.clicks, x.open().lookup(orderId).status], [2, 0, 'hold']);
  }
  for (const patch of [{ duplicate: 'false' }, { channel: 'other' }, { unexpected: true }]) {
    const x = setup(t);
    x.issued = patch;
    assert.equal((await x.run()).status, 'hold');
    assert.equal(x.gets, 0);
  }
});

test('중단, 클릭 직후 단절, 불명확한 발신 확인은 영구 보류하며 오류를 숨긴다', async t => {
  for (const point of ['stage', 'send', 'receipt', 'wrong']) {
    const x = setup(t);
    if (point === 'wrong') x.ui.receipt = () => ({ ...x.proof, sent: true, buyerId: 'other' });
    else x.ui[point] = () => { if (point === 'send') x.clicks++; throw Error(accessCode + orderId + buyerId); };
    const result = await x.run();
    assert.equal(result.status, 'hold');
    assert.ok(![accessCode, orderId, buyerId].some(v => JSON.stringify(result).includes(v)));
    assert.equal((await x.open().deliver(x.ui)).status, 'hold');
    assert.deepEqual([x.posts, x.clicks], [1, point === 'stage' ? 0 : 1]);
  }
});

test('원장과 지문이 없거나 손상됐으면 자동 복구하지 않는다', async t => {
  const x = setup(t, false);
  assert.equal((await x.run()).status, 'hold');
  assert.equal(fs.existsSync(x.root), false);
  assert.equal(x.initialize().status, 'ready');
  assert.equal(x.initialize().status, 'hold');
  fs.writeFileSync(x.source, 'bad data');
  assert.equal(x.preflight().status, 'hold');
  assert.equal((await x.run()).status, 'hold');
  assert.equal(x.lookup(orderId).status, 'new');
  fs.writeFileSync(x.source, 'fake zip');
  assert.equal((await x.run()).status, 'sent');
  fs.truncateSync(join(x.root, key, 'sent'));
  assert.equal(x.lookup(orderId).status, 'hold');
  fs.rmSync(x.root, { recursive: true });
  assert.equal(x.initialize().status, 'hold');
  assert.equal(x.lookup(orderId).status, 'hold');
  fs.copyFileSync(x.root + '.initialized', join(x.home, 'ready'));
  fs.symlinkSync(x.home, x.root, 'junction');
  assert.equal(x.preflight().status, 'hold');
});
