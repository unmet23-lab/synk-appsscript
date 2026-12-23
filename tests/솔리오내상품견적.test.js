'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const directory = path.join(__dirname, '../experiences/synk-home-v2/public/shift/solio');
const read = file => fs.readFileSync(path.join(directory, file), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const script = read('own-quote.mjs');
// 2026-12-23부터 이 칸은 접혀 있다가 체험 무대의 링크(옛 자리표 #solio-quote)를 누르거나 주소가 가리킬 때 펼쳐진다
const trial = html.slice(html.indexOf('<section id="own-quote"'), html.indexOf('<section class="tools"'));
const totals = { cake: '129,000원', flower: '114,000원', nail: '51,000원', photo: '64,000원', cup: '27,000원' };

function load(hash = '') {
  const all = new Map();
  const sent = [], copies = [];
  function make(tagName, id, attrs = {}) {
    const events = new Map();
    const node = {
      tagName, id, isConnected: true, attrs, textContent: '', value: '', hidden: false,
      getAttribute: k => attrs[k], hasAttribute: k => k in attrs,
      setAttribute(k, v) { attrs[k] = v; }, removeAttribute(k) { delete attrs[k]; },
      addEventListener(k, fn) { events.set(k, fn); },
      fire(type, patch = {}) {
        events.get(type)({ type, isTrusted: true, button: 0, preventDefault() {}, ...patch });
      },
      closest() { return null; }, querySelector: key => all.get(key.slice(1)), scrollIntoView() {}, select() { this.selected = this.value; }
    };
    all.set(id, node);
    return node;
  }
  const section = make('SECTION', 'own-quote');
  const opener = make('A', 'solio-quote', { href: '#own-quote' });
  opener.hidden = true;
  section.hidden = true;
  section.contains = () => true;
  const links = Object.keys(totals).map(id => make('A', 'quote-' + id, { 'data-sq-case': id }));
  section.querySelectorAll = () => links;
  const host = make('DIV', 'sq-host');
  const shadow = make('DIV', 'root');
  shadow.append = () => {};
  host.attachShadow = options => { assert.equal(options.mode, 'closed'); return shadow; };
  const editor = make('DIV', 'editor');
  const template = make('TEMPLATE', 'sq-template');
  template.content = { cloneNode: () => ({ querySelector: () => editor }) };
  for (const [, tag, id] of trial.slice(trial.indexOf('<template')).matchAll(/<(\w+)\b[^>]*\bid="(sq-[\w-]+)"/g)) {
    if (id !== 'sq-template') make(tag.toUpperCase(), id, id === 'sq-mail' ? { href: 'mailto:hello@synk.im' } : {});
  }
  const window = make('WINDOW', 'window');
  const location = { hash, assign: url => sent.push(new URL(url)) };
  const document = { getElementById: k => all.get(k) };
  const navigator = { clipboard: { async writeText(value) { copies.push(value); } } };
  vm.runInNewContext(script, { window, document, location, navigator, AbortController });
  assert.equal(opener.hidden, false);
  assert.equal(section.hidden, !/^#(?:quote-|solio-quote$|own-quote$)/.test(hash));
  opener.fire('click');
  assert.equal(section.hidden, false);
  const node = id => all.get('sq-' + id);
  function fill(id, value) { node(id).value = String(value); node(id).fire('input'); }
  function go(id) { location.hash = '#quote-' + id; window.fire('hashchange'); }
  return { window, fill, go, node, copies, sent, navigator };
}

test('무료 견적 체험은 본문, 글꼴과 기존 상담을 유지하고 전용 자산만 연결한다', () => {
  for (const file of ['own-quote.css', 'own-quote.mjs']) {
    const version = crypto.createHash('sha256').update(read(file)).digest('hex').slice(0, 12);
    assert.ok(html.includes('/shift/solio/' + file + '?v=' + version));
  }
  assert.ok(trial.length > 500, '견적 칸은 도구 줄 바로 앞에 있다');
  assert.match(html, /<a class="go" id="solio-quote" href="#own-quote" hidden>/);
  for (const id of ['own-quote', 'solio-quote', 'solio-cake', 'solio-trial', 'solio-workshop', 'solio-consult', 'solio-inquiry']) {
    assert.equal(html.split('id="' + id + '"').length, 2);
  }
  assert.match(trial, /id="sq-host" data-clarity-mask="true"/);
  assert.doesNotMatch(trial, /<form|<video|<iframe|<input[^>]+\bname=/);
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|sendBeacon|Storage|indexedDB|\.cookie|innerHTML|postMessage/);
});

test('다섯 업종의 직접 링크, 기본 견적, 고정 상담 문구와 복사를 구분한다', () => {
  for (const [id, amount] of Object.entries(totals)) {
    assert.ok(trial.includes('href="#quote-' + id + '"'));
    const { node, fill, sent, copies } = load('#quote-' + id);
    assert.equal(node('total').textContent, amount);
    const draft = node('draft').textContent;
    assert.ok(draft.length > 20);
    fill('item', '개인 상품명');
    fill('price', '13,090');
    fill('option', '옵션 예시');
    fill('extra', 10);
    fill('count', 4);
    assert.equal(node('total').textContent, '52,400원');
    assert.deepEqual(copies, []);
    node('copy').fire('click');
    assert.match(copies[0], /개인 상품명 13,090원 × 4/);
    assert.match(copies[0], /옵션 예시 10원 × 4/);
    assert.match(copies[0], /52,400원/);
    node('copy-ask').fire('click');
    assert.equal(copies[1], draft);
    node('mail').fire('click', { isTrusted: false });
    assert.deepEqual(sent, []);
    node('mail').fire('click');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].protocol, 'mailto:');
    assert.equal(sent[0].pathname, 'hello@synk.im');
    assert.equal(sent[0].searchParams.get('body'), draft);
    assert.doesNotMatch(decodeURIComponent(sent[0].href), /개인 상품명|옵션 예시|13,090|52,400/);
    node('reset').fire('click');
    assert.equal(node('total').textContent, amount);
  }
});
test('유효하지 않은 금액이나 수량으로 예전 견적을 복사하지 못한다', () => {
  const { node, fill, copies } = load();
  for (const [id, v] of [
    ['price', '1,0'], ['count', 0], ['count', 1.5], ['count', 1000], ['price', 10000000],
    ['price', '1e4'], ['extra', -1], ['option', ''], ['item', '   '], ['item', 'x'.repeat(61)]
  ]) {
    fill(id, v);
    assert.ok(node('error').textContent);
    assert.ok(node('result').hidden);
    assert.equal(node('output').textContent, '');
    node('copy').fire('click');
    node('reset').fire('click');
  }
  node('price').value = '';
  node('copy').fire('click');
  assert.deepEqual(copies, []);
});

test('같은 업종은 이어 쓰고 다른 업종이나 페이지 이탈 시 기존 입력값을 비운다', () => {
  const { node, fill, go, window } = load('#quote-flower');
  fill('item', '임시 상품');
  fill('extra', 0);
  fill('option', '');
  go('flower');
  assert.equal(node('item').value, '임시 상품');
  assert.equal(node('total').textContent, '105,000원');
  go('nail');
  go('flower');
  assert.equal(node('item').value, '장미 다발 중형');
  fill('price', 0);
  window.fire('pagehide');
  assert.equal(node('total').textContent, totals.flower);
});

test('입력 직전과 직후 모두 빈 옵션 이름도 포커스를 옮기면 오류로 표시한다', () => {
  const { fill, node } = load();
  fill('extra', 0);
  fill('option', '');
  fill('extra', 1000);
  const option = node('option');
  assert.equal(option.getAttribute('aria-invalid'), 'true');
  fill('option', 'x');
  fill('option', '');
  option.fire('blur');
  assert.equal(option.getAttribute('aria-invalid'), 'true');
  assert.equal(node('result').hidden, true);
});

test('복사 문구에 가상 상품 조건을 붙이고 0원으로 제외한 추가 항목은 지운다', () => {
  const conditions = { cake: /8자/, flower: /배송을 제외/, nail: /제거를 제외/, cup: /5자/ };
  for (const [id, condition] of Object.entries(conditions)) {
    const { fill, node, copies } = load('#quote-' + id);
    const option = node('option').value;
    fill('extra', '0');
    node('copy').fire('click');
    assert.match(copies[0], condition);
    assert.match(copies[0], /배송비/);
    assert.ok(!copies[0].includes(option + ' 0원'));
    fill('item', '나만의 상품');
    node('copy').fire('click');
    assert.doesNotMatch(copies[1], condition);
    assert.match(copies[1], /배송비/);
  }
});

const nextTurn = () => new Promise(resolve => setImmediate(resolve));
const transfer = data => 'SOLIO-QUOTE-1 ' + JSON.stringify(data);

test('앱에 옮기는 코드에는 업종과 견적 필드 다섯 개만 순서대로 담는다', async () => {
  for (const industry of Object.keys(totals)) {
    const { node, fill, copies, sent } = load('#quote-' + industry);
    fill('item', '  꽃 "A" <B>\\하나  ');
    fill('price', '9,999,999');
    fill('count', '999');
    fill('option', '포장');
    fill('extra', '0');
    assert.deepEqual(copies, []);
    node('continue').fire('click', { isTrusted: false });
    node('continue').fire('click', { defaultPrevented: true });
    node('item').fire('compositionstart');
    node('continue').fire('click');
    assert.deepEqual(copies, []);
    node('item').fire('compositionend');
    node('continue').fire('click');
    await nextTurn();
    assert.deepEqual(copies, [transfer({
      industry, product: '꽃 "A" <B>\\하나', price: 9999999, quantity: 999, option: '포장', extra: 0
    })]);
    assert.ok(node('transfer-status').textContent);
    assert.equal(node('code').value, '');
    assert.deepEqual(sent, []);
    node('copy-ask').fire('click');
    assert.equal(copies[1], node('draft').textContent);
    assert.equal(node('transfer-status').textContent, '');
    node('reset').fire('click');
    node('continue').fire('click');
    const data = JSON.parse(copies[2].slice('SOLIO-QUOTE-1 '.length));
    assert.equal(data.industry, industry);
    assert.equal(data.product, node('item').value);
    assert.equal((data.price + data.extra) * data.quantity, Number(totals[industry].replace(/[,원]/g, '')));
  }
});

test('견적 복사 직전의 금액 오류와 숨은 문자, 이름 없는 유료 옵션은 앱으로 보내지 않는다', () => {
  const { node, copies } = load();
  for (const [id, bad] of [['item', '상품\u2028두 줄'], ['item', '얇은\u00ad기호'], ['item', '공백\u200b'], ['option', '옵션\u202e'],
    ['price', '01'], ['count', '1000'], ['extra', '10,000,000'], ['option', ' ']]) {
    node(id).value = bad;
    node('continue').fire('click');
    assert.equal(node('code').value, '');
    assert.ok(node('result').hidden);
    node('reset').fire('click');
  }
  assert.deepEqual(copies, []);
});

test('직접 선택용 코드는 복사 실패 때만 보이고 편집, 이탈, 복사 종류가 바뀌면 지워진다', async () => {
  const { window, node, fill, go, navigator, sent } = load();
  assert.match(trial, /<textarea\b[^>]*id="sq-code"[^>]*>/);
  assert.equal(node('code').tagName, 'TEXTAREA');
  navigator.clipboard = undefined;
  fill('extra', '0');
  node('continue').fire('click');
  await nextTurn();
  assert.equal(node('code').value, transfer({
    industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 3, option: '토퍼', extra: 0
  }));
  node('code').fire('focus');
  assert.equal(node('code').selected, node('code').value);
  node('price').fire('blur');
  assert.ok(node('code').value);
  for (const change of [() => fill('option', '새 옵션'), () => node('reset').fire('click'),
    () => go('cup'), () => node('copy').fire('click'), () => node('copy-ask').fire('click'),
    () => window.fire('pagehide'), () => node('item').fire('compositionstart')]) {
    node('continue').fire('click');
    await nextTurn();
    assert.ok(node('code').value);
    change();
    assert.equal(node('code').value, '');
    assert.equal(node('transfer-status').textContent, '');
  }
  assert.deepEqual(sent, []);
});

test('복사가 늦게 실패해도 이미 바꾼 견적 내용은 화면에 돌아오지 않는다', async () => {
  const { node, fill, navigator } = load();
  let fail;
  navigator.clipboard.writeText = () => new Promise((resolve, reject) => { fail = reject; });
  node('continue').fire('click');
  fill('item', '달라진 상품');
  fail(new Error('denied'));
  await nextTurn();
  assert.equal(node('code').value, '');
  assert.equal(node('transfer-status').textContent, '');
});
