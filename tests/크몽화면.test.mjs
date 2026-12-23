import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createUI, discardDraft } from '../tools/책자동화/크몽화면.mjs';

const name = 'fixture.zip', input = { file: resolve(name), message: '가상 본문\n둘째 줄' };
const denied = promise => assert.rejects(promise, { message: '크몽 화면 확인 필요' });

function setup(editable = false) {
  const s = { orderPath: '/seller/test', chatPath: '/inboxes', salePanel: '#sale', panel: '#chat', editor: '#edit',
    file: '#file', send: '#send', sendText: '전송', previewOnly: true, attachment: { css: '#zip' }, ready: { css: '#ready', value: '완료' } };
  const same = { seller: '싱크펄스', productId: '899460', orderId: 'mock-1', buyerId: 'u2', clear: true };
  const sale = { ...same, status: 'paid', plan: 'STANDARD', price: 59000, quantity: 1, weeks: 52, lang: 'ko', paidAt: '2026-12-24T00:00:00+09:00' };
  const chat = { ...same, roomId: 'r3', unsent: true }, dom = {}, x = { s, sale, chat, dom, clicks: 0, uploads: 0 };
  class Element {
    innerText = ''; checkVisibility() { return !this.hidden; } closest() { return null; }
    contains(node) { return !node.outside; } matches() { return !!this.disabled; }
    getAttribute(attr) { return this[attr]; } hasAttribute(k) { return k === 'contenteditable'; }
    dispatchEvent(e) { assert.equal(e.type, 'input'); }
  }
  class Area extends Element { set value(v) { this.innerText = v; } get value() { return this.innerText; } }
  class File extends Element { type = 'file'; files = []; }
  class Button extends Element { type = 'button'; innerText = '전송'; click() { x.clicks++; if (x.disconnect) throw Error(input.message); } }
  dom[s.salePanel] = new Element(); dom[s.panel] = new Element();
  const editor = dom[s.editor] = editable ? Object.assign(new Element(), { isContentEditable: true }) : new Area();
  const file = dom[s.file] = new File();
  x.button = dom[s.send] = new Button();
  for (const k of ['orderId', 'buyerId', 'roomId', 'seller', 'productId']) {
    s[k] = { css: '#' + k, attr: 'data' };
    dom['#' + k] = Object.assign(new Element(), { data: chat[k] });
  }
  const doc = { sale, chat, querySelectorAll: css => dom[css] ? [dom[css], ...(x.multi === css ? [dom[css]] : [])] : [],
    proof: () => ({ message: editor.innerText, name, size: 42, attachments: 1, roomId: chat.roomId, orderId: chat.orderId, buyerId: chat.buyerId }),
    receipt: () => ({ ...doc.proof(), sent: true }) };
  function page(pathname) {
    return { location: { origin: 'https://kmong.com', pathname },
      async evaluate(fn, arg) {
        x.before?.(arg?.mode);
        const globals = { location: this.location, document: doc, HTMLTextAreaElement: Area, HTMLButtonElement: Button, HTMLInputElement: File };
        const old = Object.fromEntries(Object.keys(globals).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
        try { Object.assign(globalThis, globals); return fn(arg); }
        finally { for (const k of Object.keys(globals)) old[k] ? Object.defineProperty(globalThis, k, old[k]) : delete globalThis[k]; }
      },
      async setInputFiles(css, paths) {
        assert.equal(css, s.file); assert.deepEqual(paths, [input.file]); x.uploads++;
        file.files = [{ name, size: 42 }];
        dom['#zip'] = Object.assign(new Element(), { innerText: name });
        dom['#ready'] = Object.assign(new Element(), { innerText: '완료' });
      } };
  }
  const options = { selectors: s, orderPage: page(s.orderPath), chatPage: page(s.chatPath),
    readSale: () => document.sale, readChat: () => document.chat, readComposer: () => ({ ...document.proof(), ready: true }),
    readReceipt: () => document.receipt() };
  const ui = createUI(options);
  return Object.assign(x, { ui, options, doc, editor, file, stage: async () => { await ui.read(); await ui.stage(input); } });
}

test('두 입력창 모두 미리보기와 발신 확인을 거쳐 한 번만 클릭한다', async () => {
  for (const editable of [true, false]) {
    const x = setup(editable);
    if (editable) Object.assign(x.editor, { innerHTML: '<br>', innerText: '\n' });
    x.button.disabled = true;
    if (editable) Object.assign(x.button, { type: 'submit', innerText: '', 'aria-label': '전송' });
    await x.stage();
    x.button.disabled = false;
    await x.ui.read();
    assert.equal((await x.ui.inspect()).ready, true);
    await x.ui.read();
    assert.deepEqual([x.uploads, x.clicks], [1, 0]);
    await x.ui.send();
    await denied(x.ui.send());
    assert.equal((await x.ui.receipt()).sent, true);
    assert.equal(x.clicks, 1);
  }
});

test('잘못된 거래 화면, 기존 본문이나 첨부, 불확실한 발송 이력은 첫 조회에서 거절한다', async () => {
  for (const change of [x => x.options.orderPage.location.origin = 'https://kmong.com.invalid', x => x.options.chatPage.location.pathname = '/other',
    x => x.editor.value = input.message, x => x.editor.readOnly = true, x => x.file.files.push({ name, size: 42 }),
    x => x.dom['#zip'] = x.editor, x => x.multi = '#chat', x => x.chat.unsent = false, x => x.file.disabled = true,
    x => x.dom['#buyerId'].outside = true, x => x.dom['#buyerId'].data = 'other', x => x.dom['#chat'].hidden = true]) {
    const x = setup(); change(x);
    await denied(x.ui.read());
    assert.deepEqual([x.uploads, x.clicks], [0, 0]);
  }
  const x = setup();
  x.s.orderPath = x.options.orderPage.location.pathname = '/orders/buyer/test';
  await denied(createUI(x.options).read());
  x.s.previewOnly = false;
  assert.throws(() => createUI(x.options), /화면 확인 필요/);
});

test('단일 br 이외의 공백과 작성 중인 내용은 그대로 둔다', async () => {
  for (const [innerHTML, innerText] of [[' ', ''], [' ', ' '], ['<br><br>', '\n'], ['<br> ', '\n '], ['본문', '본문']]) {
    const x = setup(true);
    Object.assign(x.editor, { innerHTML, innerText });
    await denied(x.ui.read());
    assert.deepEqual([x.editor.innerHTML, x.editor.innerText], [innerHTML, innerText]);
  }
});

test('단추가 거래 영역에 하나만 있고 제출 위험과 문구 혼동이 없어야 첫 조회를 통과한다', async () => {
  for (const change of [x => delete x.dom['#send'], x => x.multi = '#send', x => x.button.outside = true, x => x.button.hidden = true,
    x => x.dom['#send'] = Object.assign(x.dom['#chat'], { type: 'button', innerText: '전송' }), x => x.button.type = 'reset',
    x => Object.assign(x.button, { type: 'submit', form: {} }), x => x.button.innerText = '구매', x => x.button.innerText = '',
    x => x.button['aria-label'] = '삭제', x => Object.assign(x.button, { innerText: '삭제', 'aria-label': '전송' }),
    x => Object.assign(x.button, { innerText: '', 'aria-label': '전송 취소' })]) {
    const x = setup(); change(x);
    await denied(x.ui.read());
    assert.deepEqual([x.uploads, x.clicks], [0, 0]);
  }
});

test('재조회나 입력 순간에 방이 바뀌면 본문을 넣지 않는다', async () => {
  const x = setup();
  await x.ui.read();
  x.dom['#roomId'].data = x.chat.roomId = 'r4';
  await denied(x.ui.read());
  for (const change of [y => y.dom['#roomId'].data = 'r4', y => y.dom['#ready'].innerText = '실패',
    y => y.file.files.push({}), y => y.file.files[0].size++]) {
    const y = setup();
    y.before = mode => { if (mode === 'fill') change(y); };
    await denied(y.stage());
    assert.equal(y.editor.value, '');
  }
});

test('첨부 직후 다른 파일이나 초안이 보이면 입력하지 않고 입력 뒤에는 바뀐 초안을 거절한다', async () => {
  for (const change of [x => x.file.files[0].name = 'other.zip', x => x.multi = '#zip', x => x.editor.value = '기존 내용']) {
    const x = setup();
    x.before = mode => { if (mode === 'attached') change(x); };
    await denied(x.stage());
    assert.notEqual(x.editor.value, input.message);
  }
  for (const change of [x => x.editor.value += ' ', x => x.file.files[0].size++, x => x.file.files.push({}),
    x => x.dom['#buyerId'].data = 'other', x => x.button.innerText = '삭제']) {
    const x = setup();
    await x.stage(); await x.ui.read(); await x.ui.inspect();
    change(x);
    await denied(x.ui.read());
    await denied(x.ui.send());
    assert.equal(x.clicks, 0);
  }
});

test('관측 뒤 클릭 순간에 상대, 주문, 본문, 첨부나 단추가 달라지면 중단한다', async () => {
  for (const change of [x => x.dom['#buyerId'].data = 'U2', x => x.dom['#roomId'].data = 'r4', x => x.dom['#orderId'].data = 'mock-2',
    x => x.file.files[0].size++, x => x.file.files[0].name = 'other.zip', x => x.multi = '#zip', x => x.dom['#ready'].innerText = '대기',
    x => x.editor.value += ' ', x => x.dom['#send'].innerText = '삭제', x => x.multi = '#send', x => x.dom['#send'].disabled = true,
    x => Object.assign(x.button, { type: 'submit', form: {} })]) {
    const x = setup();
    await x.stage(); await x.ui.inspect();
    x.before = mode => { if (mode === 'send') change(x); };
    await denied(x.ui.send());
    await denied(x.ui.send());
    assert.equal(x.clicks, 0);
  }
});

test('클릭 전에 중단되면 입력한 UI만 본문을 한 번 비우고 첨부를 남긴다', async () => {
  for (const editable of [false, true]) {
    const x = setup(editable);
    await x.stage(); await x.ui.inspect();
    x.button.disabled = true;
    await denied(x.ui.send());
    await discardDraft({ ...x.ui });
    assert.equal(x.editor.innerText, input.message);
    await discardDraft(x.ui);
    assert.deepEqual([x.editor.innerText, x.uploads, x.clicks], ['', 1, 0]);
    assert.deepEqual(x.file.files, [{ name, size: 42 }]);
    x.editor.innerText = input.message;
    await discardDraft(x.ui);
    assert.equal(x.editor.innerText, input.message);
  }
});

test('직접 입력하지 않았거나 지우는 순간 거래나 파일, 본문이 다르면 손대지 않는다', async () => {
  const prior = setup();
  prior.before = mode => { if (mode === 'fill') prior.editor.value = input.message; };
  await denied(prior.stage());
  await discardDraft(prior.ui);
  assert.equal(prior.editor.value, input.message);
  for (const change of [x => x.dom['#roomId'].data = 'r4', x => x.dom['#buyerId'].data = 'other',
    x => x.dom['#orderId'].data = 'mock-2', x => x.file.files[0].size++, x => x.file.files.push({}),
    x => x.dom['#zip'].innerText = 'other.zip', x => x.dom['#ready'].innerText = '대기', x => x.editor.value += ' ']) {
    const x = setup();
    await x.stage();
    let expected;
    x.before = mode => {
      if (mode === 'discard') { change(x); expected = x.editor.value; }
    };
    await discardDraft(x.ui);
    assert.equal(x.editor.value, expected);
    assert.equal(x.clicks, 0);
  }
});

test('클릭 후 단절되어도 원문을 숨기고 재클릭하거나 지우지 않는다', async () => {
  const x = setup();
  await x.stage(); await x.ui.inspect();
  x.disconnect = true;
  await denied(x.ui.send());
  await denied(x.ui.send());
  await discardDraft(x.ui);
  assert.equal(x.editor.value, input.message);
  assert.equal(x.clicks, 1);
});

test('빈 응답과 발신 대기를 거쳐 1초 뒤 도착한 증거를 확인한다', { timeout: 3000 }, async () => {
  const x = setup();
  await x.stage(); await x.ui.inspect(); await x.ui.send();
  const start = performance.now(), success = x.doc.receipt;
  let reads = 0;
  x.doc.receipt = () => {
    if (++reads === 1) return null;
    return performance.now() - start < 1050 ? { sent: false } : success();
  };
  assert.equal((await x.ui.receipt()).sent, true);
  assert.ok(reads > 2 && performance.now() - start >= 1050);
  assert.equal(x.clicks, 1);
});

test('말풍선이 없다가 이 거래의 완전한 대기 증거가 보이면 발송은 한 번만 하고 완료까지 조회한다', async () => {
  const x = setup();
  await x.stage(); await x.ui.inspect(); await x.ui.send();
  const success = x.doc.receipt();
  const responses = [undefined, { ...success, sent: false }, success];
  let reads = 0;
  x.doc.receipt = () => responses[reads++];
  assert.deepEqual(await x.ui.receipt(), success);
  assert.deepEqual([reads, x.clicks], [3, 1]);
});

test('거래 정보가 일부만 있거나 대기 또는 완료 증거가 실제 거래와 다르면 즉시 멈춘다', async () => {
  for (const patch of [{ orderId: 'mock-2' }, { roomId: 'r4' }, { buyerId: 'other' }, { message: '다른 본문' },
    { attachments: 2 }, { name: 'other.zip' }, { size: null }, { size: '42' }, { size: 43 }, { extra: true }]) {
    for (const kind of ['partial', 'pending', 'sent']) {
      const x = setup();
      await x.stage(); await x.ui.inspect(); await x.ui.send();
      let reads = 0;
      const success = x.doc.receipt;
      const invalid = { ...(kind === 'partial' ? {} : success()), sent: kind === 'sent', ...patch };
      x.doc.receipt = () => ++reads === 1 ? invalid : success();
      await denied(x.ui.receipt());
      await discardDraft(x.ui);
      assert.deepEqual([reads, x.clicks, x.editor.value], [1, 1, input.message]);
    }
  }
});

test('발신 대기가 계속되면 2초까지 읽고 다시 보내지 않는다', { timeout: 3500 }, async () => {
  const x = setup();
  await x.stage(); await x.ui.inspect(); await x.ui.send();
  x.doc.receipt = () => ({ sent: false });
  const start = performance.now();
  await denied(x.ui.receipt());
  const elapsed = performance.now() - start;
  assert.ok(elapsed >= 1950 && elapsed < 2500);
  await denied(x.ui.receipt());
  await denied(x.ui.send());
  assert.equal(x.clicks, 1);
});

test('발신 화면 응답이 끊기면 제한 시간 안에 보류한다', { timeout: 3500 }, async () => {
  const x = setup();
  await x.stage(); await x.ui.inspect(); await x.ui.send();
  const page = x.options.chatPage, evaluate = page.evaluate.bind(page);
  page.evaluate = (fn, arg) => fn === x.options.readReceipt ? new Promise(() => {}) : evaluate(fn, arg);
  await denied(x.ui.receipt());
  await denied(x.ui.send());
  assert.equal(x.clicks, 1);
});
