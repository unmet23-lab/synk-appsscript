'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('../../tests/lib/큰견줌.cjs');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {fs} = require('../src/write-guard.cjs');
const book = require('../src/estimate-shop-book.cjs');
const {session} = require('../src/estimate-shop-transfer.cjs');
const print = require('../src/estimate-shop-print.cjs');

const owner = 'synthetic-shop';
const valid = () => true;
const menu = {flavor: '딸기', size: '1호'};
const rate = {...menu, base: 32000, free: 3, per: 500, recipe: [],
  extras: [{name: '토퍼', price: 1000}, {name: '생일초', price: 2000}]};
const calc = {op: 'calc', ...menu, count: 2, letters: 5, extras: ['생일초', '토퍼']};
const spec = {...menu, count: 2, day: '2028-03-12', time: '09:05', minutes: 30, lettering: true};
const form = {op: 'quotePdf', shop: '가상 공방', account: '시험은행 000', memo: '예약\n확인', logo: false, confirmed: true};
const pdf = Buffer.from('%PDF-1.7\n<</Type /Pages /Count 1>>\n<</Type /Page>>\n%%EOF\n');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-pdf-'));
  t.after(() => {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  const file = path.join(dir, '새 견적.PDF');
  const parent = {}, controller = new AbortController();
  const dialog = {
    showOpenDialog: t.mock.fn(async () => ({canceled: true})),
    showSaveDialog: t.mock.fn(async () => ({canceled: false, filePath: file}))
  };
  const render = t.mock.method(print, 'renderPdf', async () => pdf);
  const dispatch = session(dir, owner);
  const read = () => book.shopBook(dir, {op: 'read'}, valid);
  const act = x => book.shopBook(dir, {revision: read().revision, ...x}, valid);
  act({op: 'label', kind: 'addon', name: '생일초'});
  act({op: 'rate', rate});
  const {orders: [{id}]} = act({op: 'add', spec, link: 'new', consent: true, code: ''});
  const {estimate} = act(calc);
  const preview = () => ({...form, source: 'preview', revision: read().revision, estimate: structuredClone(estimate)});
  const sent = seq => ({...form, source: 'sent', revision: read().revision, id, seq});
  const send = (x, check = valid) => dispatch(x, check, {dialog, parent, signal: controller.signal});
  return {dir, file, parent, controller, dialog, render, dispatch, act, read, id, estimate, preview, sent, send};
}

function rejects(promise, code) {
  return assert.rejects(promise, error => {
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    assert.deepEqual(Object.keys(error), ['code']);
    assert.equal(error.cause, undefined);
    return true;
  });
}

test('미리보기는 장부에서 재계산하고 새 파일 한 개와 평소 읽기 응답만 남긴다', async t => {
  const {dir, file, parent, controller, dialog, render, read, estimate, preview, send} = fixture(t);
  const db = path.join(dir, 'shop-book.sqlite'), before = fs.readFileSync(db);
  const request = preview();
  assert.equal(estimate.totalWon, 72000);
  const result = await send(request);
  assert.deepEqual(result, read());
  큰견줌(fs.readFileSync(db), before);
  assert.deepEqual(fs.readFileSync(file), pdf);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.readdirSync(dir).length, 2);
  assert.equal(dialog.showOpenDialog.mock.callCount(), 0);
  assert.deepEqual(dialog.showSaveDialog.mock.calls[0].arguments, [parent, {
    defaultPath: 'estimate.pdf', filters: [{name: 'PDF 파일', extensions: ['pdf']}]
  }]);
  const [data, signal] = render.mock.calls[0].arguments;
  assert.equal(signal, controller.signal);
  assert.notEqual(data.estimate, request.estimate);
  assert.deepEqual(data, {shop: form.shop, account: form.account, memo: form.memo, logo: '',
    date: result.today, number: null, pickup: '', estimate});
});

test('최신 보낸 판은 가격 변경과 마감 뒤에도 당시 금액을 쓰고 번호와 픽업 시각만 더한다', async t => {
  const {act, read, id, estimate, render, sent, send} = fixture(t);
  act({op: 'sent', id, estimate});
  const second = act({...calc, extras: ['토퍼']}).estimate;
  act({op: 'sent', id, estimate: second});
  act({op: 'rate', rate: {...rate, base: 90000}});
  act({op: 'done', id, done: true});
  await rejects(send(sent(1)), 'QUOTE');
  const view = await send({...sent(2), account: '', memo: ''});
  assert.deepEqual(view, read());
  assert.ok(view.orders[0].code);
  assert.equal(render.mock.callCount(), 1);
  assert.deepEqual(render.mock.calls[0].arguments[0], {shop: form.shop, account: '', memo: '', logo: '',
    date: view.today, number: 1, pickup: '2028-03-12 09:05', estimate: second});
});

test('미발송, 사양 변경, 취소, 무효, 잘못된 번호와 없는 주문은 렌더링 전에 거절한다', async t => {
  const {act, id, estimate, sent, send, render} = fixture(t);
  await rejects(send(sent(1)), 'QUOTE');
  act({op: 'sent', id, estimate});
  for (const seq of [0, -1, '1', 1.5, 2, Number.MAX_SAFE_INTEGER + 1]) await rejects(send(sent(seq)), 'QUOTE');
  await rejects(send({...sent(1), id: randomUUID()}), 'NOT_FOUND');
  await rejects(send({...sent(1), id: '1'}), 'PDF_INPUT');
  await rejects(send({...sent(1), estimate}), 'PDF_INPUT');
  const old = sent(1);
  act({op: 'edit', id, spec: {...spec, time: '10:00'}});
  await rejects(send(old), 'STALE');
  await rejects(send(sent(1)), 'QUOTE');
  act({op: 'cancel', id});
  await rejects(send(sent(1)), 'CANCELLED');
  act({op: 'resume', id});
  act({op: 'edit', id, spec});
  act({op: 'voidSent', id, seq: 1});
  await rejects(send(sent(1)), 'QUOTE');
  assert.equal(render.mock.callCount(), 0);
});

test('미리보기의 단가, 옵션, 합계, 키와 배열을 모두 대조한다', async t => {
  const {preview, act, send, render, estimate} = fixture(t);
  const x = preview(), row = estimate.extras[0];
  for (const key of ['base', 'free', 'per', 'count', 'letters', 'letterWon', 'optionWon', 'unitWon', 'totalWon']) {
    await rejects(send({...x, estimate: {...estimate, [key]: estimate[key] + 1}}), 'QUOTE');
  }
  for (const extras of [[{...row, price: 1}, estimate.extras[1]], [{...row, code: 'x'}], [row, row], ['토퍼'],
    [{name: '임의', price: 0}], Array(17).fill(row), Array(1), Object.assign([row], {key: 1})]) {
    await rejects(send({...x, estimate: {...estimate, extras}}), 'QUOTE');
  }
  for (const value of [null, {}, {...estimate, recipe: []}, {...estimate, flavor: '미등록'}]) {
    await rejects(send({...x, estimate: value}), 'QUOTE');
  }
  act({op: 'rate', rate: {...rate, base: 50000}});
  await rejects(send(x), 'STALE');
  await rejects(send(preview()), 'QUOTE');
  act({op: 'dropRate', ...menu});
  await rejects(send(preview()), 'QUOTE');
  assert.equal(render.mock.callCount(), 0);
});

test('정확한 필드와 확인이 필요하며 길이, 제어 문자, 경로와 함수 주입을 검사한다', async t => {
  const {preview, send, render, dialog, file} = fixture(t);
  const x = {...preview(), logo: true};
  for (const key of ['confirmed', 'account', 'memo', 'logo', 'estimate']) {
    const missing = {...x};
    delete missing[key];
    await rejects(send(missing), 'PDF_INPUT');
  }
  for (const extra of [
    {confirmed: false}, {confirmed: 1}, {logo: 1}, {source: 'other'}, {revision: 'bad'}, {id: randomUUID()},
    {path: file}, {renderPdf: () => pdf}, {shop: '　 '}, {shop: '빵'.repeat(41)}, {shop: '\ud800'},
    {shop: '\u200B\u3164'}, {account: '  '}, {account: '\u200B'}, {memo: ' \n '},
    {shop: '한\n줄'}, {account: '🧁'.repeat(41)}, {account: null}, {account: '\u061c'}, {account: '가\u202e'},
    {memo: '한'.repeat(161)}, {memo: '가\n나\n다'}, {memo: '\n\n'}, {memo: '\r\n'}, {memo: '\t'}, {memo: '\u2067'}, {memo: '\u0085'}
  ]) await rejects(send({...x, ...extra}), 'PDF_INPUT');
  assert.equal(dialog.showOpenDialog.mock.callCount(), 0);
  assert.equal(render.mock.callCount(), 0);
  await send({...x, logo: false, shop: '가'.repeat(40), account: '🧁'.repeat(40), memo: '나'.repeat(159) + '\n'});
});

test('로고를 고른 직후 장부 다시 읽기에 실패하면 이미지 오류와 구분한다', async t => {
  const {preview, send, render, dialog, dir} = fixture(t);
  dialog.showOpenDialog.mock.mockImplementationOnce(async () => {
    t.mock.method(book, 'shopBook', () => { throw new Error('private storage failure'); });
    return {filePaths: [path.join(dir, 'logo.png')]};
  });
  await rejects(send({...preview(), logo: true}), 'STORE');
  assert.equal(render.mock.callCount(), 0);
});

test('백업과 같은 잠금을 쓰며 세대가 바뀐 작업은 저장하지 않고 잠금을 놓는다', async t => {
  const {dispatch, preview, send, render, file, read} = fixture(t);
  const wait = Promise.withResolvers();
  render.mock.mockImplementationOnce(() => wait.promise);
  const running = send(preview());
  for (const x of [preview(), {op: 'backup'}, {op: 'inspect'}, {op: 'restore'}, {op: 'read'}]) {
    await rejects(send(x), 'BUSY');
  }
  dispatch.invalidate();
  wait.resolve(pdf);
  await rejects(running, 'AUTH_CHANGED');
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(await send({op: 'read'}), read());
  const backup = Promise.withResolvers();
  t.mock.method(require('../src/estimate-shop-vault.cjs'), 'saveVault', () => backup.promise);
  const pending = send({op: 'backup', revision: read().revision, password: 'synthetic-only'});
  await rejects(send(preview()), 'BUSY');
  backup.resolve(true);
  await pending;
});

test('새 PDF 요청은 이전 복구 확인을 폐기한다', async t => {
  const {dir, read, preview} = fixture(t);
  const payload = book.exportCopy(dir, read().revision, valid);
  t.mock.method(require('../src/estimate-shop-vault.cjs'), 'openVault', async () => payload);
  const dispatch = session(path.join(dir, 'empty'), owner);
  const call = x => dispatch({revision: '0', ...x}, valid, {dialog: {}});
  const {recovery} = await call({op: 'inspect', password: 'synthetic-only'});
  await rejects(call({...preview(), revision: '0'}), 'QUOTE');
  await rejects(call({op: 'restore', token: recovery.token}), 'EXPIRED');
});

test('로고 선택, 렌더링과 저장창 뒤에 로그인, 취소 신호와 세대를 다시 확인한다', async t => {
  const {dialog, controller, dispatch, preview, send, render, file} = fixture(t);
  await rejects(send(preview(), () => { throw new Error(file); }), 'AUTH_CHANGED');
  let active = true;
  dialog.showOpenDialog.mock.mockImplementationOnce(async () => { active = false; return {canceled: true}; });
  await rejects(send({...preview(), logo: true}, () => active), 'AUTH_CHANGED');
  assert.equal(render.mock.callCount(), 0);
  active = true;
  render.mock.mockImplementationOnce(async () => { active = false; throw new Error(file); });
  await rejects(send(preview(), () => active), 'AUTH_CHANGED');
  assert.equal(dialog.showSaveDialog.mock.callCount(), 0);
  for (const stop of [() => { active = false; }, dispatch.invalidate, () => controller.abort()]) {
    active = true;
    dialog.showSaveDialog.mock.mockImplementationOnce(async () => { stop(); return {filePath: file}; });
    await rejects(send(preview(), () => active), 'AUTH_CHANGED');
  }
  await rejects(send(preview()), 'AUTH_CHANGED');
  assert.equal(fs.existsSync(file), false);
});

test('저장 직전 다른 창에서 바뀐 장부와 같은 판에서 달라진 견적을 모두 검출한다', async t => {
  const {dialog, file, act, preview, sent, id, estimate, send} = fixture(t);
  act({op: 'sent', id, estimate});
  for (const x of [preview(), sent(1)]) {
    dialog.showSaveDialog.mock.mockImplementationOnce(async () => {
      act({op: 'sample', before: 25, after: 10});
      return {filePath: file};
    });
    await rejects(send({...x, revision: preview().revision}), 'STALE');
  }
  let after = false;
  const original = book.shopBook;
  t.mock.method(book, 'shopBook', (...args) => {
    const view = original(...args);
    if (after && args[1].op === 'calc') view.estimate.totalWon++;
    if (after && args[1].op === 'read') view.accounts[0].last = null;
    return view;
  });
  for (const x of [preview(), sent(1)]) {
    after = false;
    dialog.showSaveDialog.mock.mockImplementationOnce(async () => { after = true; return {filePath: file}; });
    await rejects(send(x), 'QUOTE');
  }
  assert.equal(fs.existsSync(file), false);
});

test('저장창에서 자정을 넘긴 견적은 전날 날짜로 저장하지 않는다', async t => {
  const {dialog, file, act, preview, sent, id, estimate, send} = fixture(t);
  act({op: 'sent', id, estimate});
  const original = book.shopBook;
  let now;
  t.mock.method(book, 'shopBook', (dir, input, valid) => original(dir, input, valid, now));
  for (const request of [preview(), sent(1)]) {
    now = new Date(2028, 1, 29, 23, 59);
    dialog.showSaveDialog.mock.mockImplementationOnce(async () => {
      now = new Date(2028, 2, 1, 0, 0);
      return {filePath: file};
    });
    await rejects(send(request), 'STALE');
  }
  assert.equal(fs.existsSync(file), false);
});

test('저장 취소와 잘못된 경로, 기존 파일, 대화창 오류에서 자료와 경로를 내보내지 않는다', async t => {
  const {dialog, dir, file, preview, send} = fixture(t);
  const save = dialog.showSaveDialog.mock;
  save.mockImplementationOnce(async () => ({canceled: true, filePath: file}));
  await rejects(send(preview()), 'PDF_CANCEL');
  save.mockImplementationOnce(async () => { throw new Error(file + form.account); });
  await rejects(send(preview()), 'PDF_SAVE');
  fs.writeFileSync(file, '기존 파일');
  const paths = [file, file + '.txt', file + ':copy.pdf', file + '\0.pdf', 'relative.pdf', path.join(dir, 'NUL.pdf'),
    '\\\\server\\share\\name.pdf', '//server/share/name.pdf', '\\\\?\\C:\\name.pdf', null, ''];
  if (process.platform !== 'win32') {
    const link = path.join(dir, 'link.pdf');
    fs.symlinkSync(file, link);
    paths.push(link);
  }
  for (const filePath of paths) {
    save.mockImplementationOnce(async () => ({filePath}));
    await rejects(send(preview()), 'PDF_SAVE');
  }
  assert.equal(fs.readFileSync(file, 'utf8'), '기존 파일');
});

test('새 PDF 동기화 실패 시 계좌가 담긴 출력 조각을 남기지 않는다', async t => {
  const {file, preview, send} = fixture(t);
  const sync = t.mock.method(fs, 'fsyncSync', () => { throw new Error('disk'); });
  await rejects(send(preview()), 'PDF_SAVE');
  sync.mock.restore();
  assert.equal(fs.statSync(file).size, 0);
});

test('인쇄 오류나 깨진 PDF, 여러 쪽, 8 MiB 초과는 저장창을 열지 않는다', async t => {
  const {render, dialog, preview, send, file} = fixture(t);
  render.mock.mockImplementationOnce(async () => { throw new Error(file + form.memo); });
  await rejects(send(preview()), 'PDF_SAVE');
  for (const data of ['pdf', pdf.subarray(1), pdf.subarray(0, -6), Buffer.concat([pdf, Buffer.from('x')]),
    Buffer.from('%PDF-1.7 /Type /Pages %%EOF'), Buffer.from('%PDF-1.7 /Type/Page /Type /Page %%EOF'),
    Buffer.concat([pdf, Buffer.alloc(8 * 1024 * 1024, 32)])]) {
    render.mock.mockImplementationOnce(async () => data);
    await rejects(send(preview()), 'PDF_SAVE');
  }
  assert.equal(dialog.showSaveDialog.mock.callCount(), 0);
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
// SOF, SOS를 가진 단일 프레임 시험용 헤더. 실제 코덱은 호출하지 않는다.
const sof = Buffer.from('ffc0000b080800100001011100', 'hex'); // 4096 x 2048
const jpeg = Buffer.concat([Buffer.from('ffd8', 'hex'), sof, Buffer.from('ffda0008010100003f0000ffd9', 'hex')]);

function fakeImages(t, nativeImage) {
  const id = require.resolve('../src/estimate-shop-pdf.cjs');
  require(id);
  const source = require.cache[id], original = source.require;
  t.mock.method(source, 'require', function (name) {
    return name === 'electron' ? {nativeImage} : original.call(this, name);
  });
}

test('로고 취소, 여러 파일, 링크, 크기 초과와 잘못된 이미지 형식은 디코딩 전 거절한다', async t => {
  const {preview, dir, dialog, render, send} = fixture(t);
  const decode = t.mock.fn();
  fakeImages(t, {createFromBuffer: decode});
  const x = {...preview(), logo: true}, file = path.join(dir, 'test.png'), jpg = path.join(dir, 'test.jpg');
  const choose = async (...filePaths) => {
    dialog.showOpenDialog.mock.mockImplementationOnce(async () => ({filePaths}));
    await rejects(send(x), 'PDF_LOGO');
  };
  await rejects(send(x), 'PDF_CANCEL');
  fs.writeFileSync(file, png);
  await choose(file, file);
  await choose('relative.png');
  await choose(file + ':alt.png');
  await choose(path.join(dir, 'absent.png'));
  if (process.platform !== 'win32') {
    const link = path.join(dir, 'link.png');
    fs.symlinkSync(file, link);
    await choose(link);
  }
  const folder = path.join(dir, 'folder.png');
  fs.mkdirSync(folder);
  try { await choose(folder); } finally { fs.rmdirSync(folder); }
  const oversized = Buffer.from(png), badFrame = Buffer.from(jpeg);
  oversized.writeUInt32BE(4097, 16);
  badFrame.writeUInt16BE(4097, 7);
  const chunk = Buffer.alloc(12);
  chunk.write('acTL', 4);
  for (const bytes of [jpeg, Buffer.from('<svg/>'), oversized, Buffer.concat([png, png]),
    Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]), Buffer.alloc(2 * 1024 * 1024 + 1)]) {
    fs.writeFileSync(file, bytes);
    await choose(file);
  }
  for (const bytes of [png, badFrame, Buffer.concat([jpeg, jpeg]), Buffer.concat([jpeg.subarray(0, 2), sof, jpeg.subarray(2)])]) {
    fs.writeFileSync(jpg, bytes);
    await choose(jpg);
  }
  assert.equal(decode.mock.callCount(), 0);
  assert.equal(render.mock.callCount(), 0);
});

test('로고를 고르는 동안에도 확인한 입력과 옵션을 고정하고 축소한 새 PNG만 인쇄한다', async t => {
  const {preview, parent, dir, dialog, render, send, estimate} = fixture(t);
  const file = path.join(dir, 'logo.JPEG');
  fs.writeFileSync(file, jpeg);
  const request = {...preview(), logo: true};
  const bitmap = Buffer.alloc(512 * 256 * 4);
  const resize = t.mock.fn(() => ({isEmpty: () => false, getSize: () => ({width: 512, height: 256}), toBitmap: () => bitmap}));
  const encode = t.mock.fn(() => ({toPNG: () => png}));
  fakeImages(t, {
    createFromBuffer: () => ({isEmpty: () => false, getSize: () => ({width: 4096, height: 2048}), resize}),
    createFromBitmap: encode
  });
  dialog.showOpenDialog.mock.mockImplementationOnce(async () => ({filePaths: [file]}));
  const running = send(request);
  request.shop = request.account = request.memo = '바뀐 값';
  request.revision = '0';
  request.estimate.extras[0].price++;
  const view = await running;
  assert.deepEqual(dialog.showOpenDialog.mock.calls[0].arguments, [parent, {
    properties: ['openFile'], filters: [{name: 'PNG/JPG 이미지', extensions: ['png', 'jpg', 'jpeg']}]
  }]);
  assert.deepEqual(resize.mock.calls[0].arguments, [{width: 512, height: 256, quality: 'best'}]);
  큰견줌(encode.mock.calls[0].arguments, [bitmap, {width: 512, height: 256}]);
  assert.deepEqual(render.mock.calls[0].arguments[0], {shop: form.shop, account: form.account, memo: form.memo,
    date: view.today, logo: 'data:image/png;base64,' + png.toString('base64'), number: null, pickup: '', estimate});
  assert.equal(JSON.stringify(view).includes('data:image'), false);
});

test('PNG 디코딩 결과도 검사하고 작은 원본의 부가 정보는 복사하지 않는다', async t => {
  const {preview, dir, dialog, render, send} = fixture(t);
  const file = path.join(dir, 'small.PNG');
  const meta = Buffer.from('00000006744558746b007465737400000000', 'hex');
  fs.writeFileSync(file, Buffer.concat([png.subarray(0, 33), meta, png.subarray(33)]));
  dialog.showOpenDialog.mock.mockImplementation(async () => ({filePaths: [file]}));
  let empty = true, height = 1;
  const encode = t.mock.fn(() => ({toPNG: () => png}));
  fakeImages(t, {
    createFromBuffer: () => ({isEmpty: () => empty, getSize: () => ({width: 1, height}), toBitmap: () => Buffer.alloc(4)}),
    createFromBitmap: encode
  });
  const request = {...preview(), logo: true};
  await rejects(send(request), 'PDF_LOGO');
  empty = false;
  height = 4097;
  await rejects(send(request), 'PDF_LOGO');
  assert.equal(encode.mock.callCount(), 0);
  height = 1;
  await send(request);
  assert.equal(encode.mock.callCount(), 1);
  assert.equal(render.mock.calls[0].arguments[0].logo, 'data:image/png;base64,' + png.toString('base64'));
});
