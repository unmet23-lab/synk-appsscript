import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const source = fs.readFileSync(new URL('../renderer/estimate/estimate-ui.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

/* 견적 비서 창 하나를 작은 DOM에 띄운다. data를 바꾸고 push하면 본체가 새 판을 준 것과 같다. acted는 창이 본체에 부탁한 일이다 */
async function open(t, first) {
  const h = { data: first, acted: [], wrote: [], answer: () => ({ ok: true }) }, { window, document } = createMiniWindow();
  let changed;
  Object.defineProperty(Object.getPrototypeOf(document.createTextNode('')), 'nodeValue', { configurable: true, get() { return this.data; }, set(value) { this.data = String(value); } });
  const root = h.root = document.createElement('div');
  root.id = 'estimate-root';
  document.body.appendChild(root);
  document.readyState = 'complete';
  document.getElementById = id => document.querySelector('#' + id);
  h.window = window;
  window.navigator.clipboard.writeText = async text => { h.wrote.push(text); };
  window.solioEstimate = {
    snapshot: async () => ({ ok: true, data: h.data }),
    action: async (type, input) => { h.acted.push(JSON.parse(JSON.stringify([type, input]))); return { data: h.data, ...h.answer(type, input) }; },
    onChanged(listener) { changed = listener; },
  };
  vm.runInNewContext(source, window);
  await settle();
  t.after(() => assert.deepEqual(window.__errors, []));
  h.push = data => { h.data = data; changed({ ok: true, data }); };
  h.button = text => [...root.querySelectorAll('button')].find(node => node.textContent === text);
  h.input = name => [...root.querySelectorAll('input,select,textarea')].filter(node => node.name === name).at(-1);
  h.type = (name, value) => { const n = h.input(name); n.value = value; for (const kind of ['input', 'change']) n.dispatchEvent(new window.Event(kind, { bubbles: true })); };
  h.hints = () => [...root.querySelectorAll('.d-hint')].map(n => n.textContent).filter(Boolean);
  return h;
}
const ASKED = { id: 't1', boxId: 'b1', kind: 'quote', status: 'reply', subject: '포스터 문의', evidenceId: 'e1', request: '견적 요청', from: '김서연' };
const QUOTE = { id: 'q1', threadId: 't1', evidenceId: 'e1', version: 1, title: '포스터 견적', subject: '포스터 문의', total: 100000, replyDraft: '포스터 견적은 100,000원입니다.' };
const DESK = { boxes: [{ id: 'b1', provider: 'naver', address: 'shop@example.com', label: 'shop@example.com', phase: 'complete' }], jobs: [], handoffs: [], threads: [ASKED], quotes: [QUOTE], capabilities: { connect: true, readyProviders: ['naver'] } };

test('「오늘」에서 보낸다는 안내는 그 단추가 설 때만 한다', async t => {
  const h = await open(t, DESK);
  h.root.querySelector('[data-row-key="t:t1"]')?.click();
  assert.ok(h.button('오늘에서 보내기'));
  assert.ok(h.hints().some(x => x.includes('「오늘」')));
  // 확인할 문의에는 초안만 보인다. 이미 답장이 나간 문의의 견적 기록에도 단추와 안내가 없다
  h.push({ ...DESK, threads: [{ ...ASKED, status: 'review' }] });
  assert.ok(h.button('초안 복사'));
  assert.deepEqual([h.button('오늘에서 보내기'), h.hints().filter(x => x.includes('「오늘」'))], [undefined, []]);
  h.push({ ...DESK, threads: [{ ...ASKED, status: 'done', sentQuoteReply: true }] });
  h.root.querySelector('[data-fk="grp:saved"]').click(); h.root.querySelector('[data-row-key="s:t1"]').click();
  assert.ok(h.button('답장 복사'));
  assert.deepEqual([h.button('오늘에서 보내기'), h.hints().filter(x => x.includes('「오늘」'))], [undefined, []]);
});

/* 이 창의 글이 손님께 받은 문의로 되읽히지 않으려면 본체가 알아야 한다(tests/solio-copy-catch.test.cjs가 그 뒤를 본다) */
test('이 창에서 복사하거나 붙여 넣은 글을 본체에 알린다. 복사는 그대로 된다', async t => {
  const h = await open(t, { ...DESK, threads: [{ ...ASKED, status: 'review' }] }), { document, Event } = h.window;
  const told = () => h.acted.filter(([name]) => name === 'ownCopy').map(([, input]) => input.text);
  h.root.querySelector('[data-row-key="t:t1"]')?.click();
  h.button('초안 복사').click(); await settle();
  assert.deepEqual([told(), h.wrote], [[QUOTE.replyDraft], [QUOTE.replyDraft]]);
  // 글을 골라 Ctrl+C를 누르신 것, 칸에 붙여 넣으신 것
  const field = document.createElement('textarea');
  document.body.appendChild(field);
  Object.assign(field, { value: '토요일 3시에 될까요?', selectionStart: 0, selectionEnd: 7 });
  field.focus();
  field.dispatchEvent(new Event('copy', { bubbles: true }));
  field.dispatchEvent(new Event('paste', { bubbles: true, clipboardData: { getData: () => '초코 케이크 얼마예요?' } }));
  // 빈 글과, 본체가 문의로 보지 않는 아주 긴 글은 알리지 않는다
  for (const text of [' ', '가'.repeat(2001)]) await h.window.navigator.clipboard.writeText(text);
  assert.deepEqual([told().slice(1), h.wrote.length], [['토요일 3시에', '초코 케이크 얼마예요?'], 3]);
});

test('저장한 견적에서 납기를 적는 방식만 바꾸셔도 아직 저장하지 않은 견적이다', async t => {
  const h = await open(t, { ...DESK, quotes: [] });
  h.button('견적 작성').click();
  h.type('title', '포스터'); h.type('deadline', '2027-01-05');
  h.button('견적 초안 저장').click(); await settle();
  assert.equal(h.acted.at(-1)[0], 'quote');
  h.type('deadlineMode', 'text');
  h.root.querySelector('[data-row-key="t:t1"]')?.click();
  h.button('오늘에서 보내기').click(); await settle();
  assert.equal(h.acted.at(-1)[0], 'quote', '저장하지 않은 채 「오늘」을 열지 않는다');
});

test('다시 이은 메일함의 주소는 이어지면 연결 폼에서 비운다', async t => {
  const cut = { ...DESK.boxes[0], problem: 'MAIL_AUTH' }, h = await open(t, { ...DESK, threads: [], quotes: [], boxes: [cut] });
  h.button('다시 잇기').click();
  assert.deepEqual([h.input('address').value, h.input('address').readOnly], ['shop@example.com', true]);
  h.type('password', 'EXAMPLE-app-pass');
  // 확인하는 사이 온 새 판에는 적던 것이 그대로다
  h.push({ ...h.data, boxes: [{ ...cut }] });
  assert.deepEqual([h.input('address').value, h.input('password').value], ['shop@example.com', 'EXAMPLE-app-pass']);
  h.push({ ...h.data, boxes: [DESK.boxes[0]] });
  assert.deepEqual([h.input('address').value, h.input('password').value, h.input('address').readOnly], ['', '', false]);
});

test('저장한 견적을 보는 중 문의가 메일 목록에 들어오면 채우기 단추와 고른 줄, 입력 칸이 바로 돌아온다', async () => {
  const thread = { id: 't1', boxId: 'b1', kind: 'quote', status: 'reply', subject: '포스터 문의', evidenceId: 'e1', request: '견적 요청' };
  const base = {
    boxes: [{ id: 'b1', provider: 'gmail', address: 'a@example.com' }],
    jobs: [{ id: 'j1', title: '지난 포스터', buildMinutes: 60, revisionMinutes: 10, directCost: 0, subcontractCost: 0 }],
    quotes: [{ id: 'q1', threadId: 't1', version: 1, title: '포스터 견적', subject: '포스터 문의', total: 100000 }],
    handoffs: [], capabilities: {},
  };
  let snapshot = { ...base, threads: [] }, changed;
  const { window, document } = createMiniWindow();
  // 작은 DOM에 없는 텍스트 노드 쓰기만 보탠다.
  Object.defineProperty(Object.getPrototypeOf(document.createTextNode('')), 'nodeValue', {
    configurable: true, get() { return this.data; }, set(value) { this.data = String(value); },
  });
  const root = document.createElement('div');
  root.id = 'estimate-root';
  document.body.appendChild(root);
  document.readyState = 'complete';
  document.getElementById = id => document.querySelector('#' + id);
  window.solioEstimate = {
    snapshot: async () => ({ ok: true, data: snapshot }),
    action: async () => ({ ok: true, data: snapshot }),
    onChanged(listener) { changed = listener; },
  };
  vm.runInNewContext(source, window);
  await settle();

  const button = text => [...root.querySelectorAll('button')].find(node => node.textContent === text);
  // 작업 기록 폼에도 같은 이름의 칸이 있어 뒤에 놓인 견적 폼 쪽을 고른다. allocation은 견적 폼에만 있다.
  const input = name => [...root.querySelectorAll('input')].filter(node => node.name === name).at(-1);
  root.querySelector('[data-fk="grp:saved"]').click();
  root.querySelector('[data-row-key="s:t1"]').click();
  assert.ok(root.textContent.includes('지금 메일 목록에 없는 문의의 견적입니다.'));
  assert.equal(button('채우기'), undefined);
  assert.equal(input('allocation'), undefined);

  snapshot = { ...base, threads: [thread] };
  changed({ ok: true, data: snapshot });

  assert.ok(button('채우기'), '채우기 단추가 다시 그려져야 한다');
  assert.equal(root.querySelector('[data-row-key="q:t1"]').getAttribute('aria-current'), 'true');
  assert.ok(input('allocation'), '견적 입력 칸도 함께 그려져야 한다');

  button('채우기').click();
  assert.ok(button('해제'));
  assert.equal(input('buildMinutes').value, '60');
  assert.deepEqual(window.__errors, []);
});
