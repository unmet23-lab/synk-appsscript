'use strict';
// node --test tests/솔리오내상품견적.test.js
// 솔리오 쪽의 「내 상품으로 바꿔 보기」(experiences/synk-home-v2/public/shift/solio/my-shop.mjs)가 넘기는 견적을 PC 앱이 같은 값으로 읽는지 본다.
// 누르고 고치는 일은 experiences/synk-home-v2/solio-my-shop-check.cjs가 브라우저로 본다. 여기서는 그 파일의 계산과 넘기는 꼴만 떼어 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { solioQuote } = require('../desktop/src/solio-launch.cjs');

const directory = path.join(__dirname, '../experiences/synk-home-v2/public/shift/solio');
const read = file => fs.readFileSync(path.join(directory, file), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const script = read('my-shop.mjs');
const mine = html.match(/<section\b[^>]*id="my-shop"[\s\S]*?<\/section>/)[0];
const totals = { cake: 43000, flower: 114000, nail: 51000, photo: 64000, cup: 27000 };

const take = pattern => { const m = script.match(pattern); assert.ok(m, 'my-shop.mjs에서 찾지 못했다 ' + pattern); return m[0]; };
const { KINDS, total, code, S } = vm.runInNewContext([
  take(/const KINDS = \{[\s\S]*?\n\};/), take(/const MONEY = .*;/), "const S = { kind: 'cake', ...KINDS.cake };",
  take(/const total = .*;/), take(/const plain = .*;/), take(/const lineOf = .*;/), take(/const code = .*;/), '({ KINDS, total, code, S })'
].join('\n'));
const sell = (kind, patch = {}) => Object.assign(S, { kind }, KINDS[kind], patch);
const opened = () => solioQuote(['app', 'synk-solio:quote?q=' + encodeURIComponent(code())]);

test('다섯 업종의 첫 값이 화면의 단추, 처음 보이는 칸과 맞는다', () => {
  assert.deepEqual([...mine.matchAll(/data-kind="(\w+)"/g)].map(m => m[1]), Object.keys(KINDS));
  for (const [kind, amount] of Object.entries(totals)) { sell(kind); assert.equal(total(), amount, kind); }
  const first = name => mine.match(new RegExp('name="' + name + '"[^>]*value="([^"]*)"'))[1];
  assert.deepEqual([first('product'), first('price'), first('quantity'), first('option'), first('extra')], ['딸기 케이크 1호', '42,000', '1', '토퍼', '1,000']);
  sell('cake');
  assert.deepEqual([S.product, S.price, S.quantity, S.option, S.extra], ['딸기 케이크 1호', 42000, 1, '토퍼', 1000], '대본이 뜨기 전과 뒤에 같은 값이 보인다');
});

test('넘긴 견적을 PC 앱이 같은 값으로 읽는다', () => {
  for (const kind of Object.keys(KINDS)) {
    sell(kind, { product: '꽃 "A" <B>\\하나', price: 9999999, quantity: 999, option: '포장', extra: 0 });
    assert.deepEqual({ ...opened() }, { industry: kind, product: '꽃 "A" <B>\\하나', price: 9999999, quantity: 999, option: '포장', extra: 0 });
  }
  sell('cake', { option: '' });
  assert.deepEqual([opened().option, opened().extra], ['', 0], '옵션을 지우면 옵션 가격도 싣지 않는다');
  sell('cake', { product: '가'.repeat(60), option: '나'.repeat(60) });
  assert.ok(opened(), '가장 긴 글도 앱의 한도 안이다');
});

test('보이지 않는 글자와 줄바꿈은 빼고 넘긴다', () => {
  for (const [bad, good] of [['상품\u2028두 줄', '상품두 줄'], ['얇은\u00ad기호', '얇은기호'], ['공백\u200b', '공백'], ['  앞뒤   빈칸 ', '앞뒤 빈칸'], ['짝 잃은\ud83d글자', '짝 잃은글자']]) {
    sell('cup', { product: bad });
    assert.equal(opened()?.product, good, JSON.stringify(bad));
  }
});

test('넣은 값은 이 화면에만 있고, 옛 계산기의 업종 주소를 이어받는다', () => {
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|sendBeacon|Storage|indexedDB|\.cookie|innerHTML|postMessage/);
  assert.match(mine, /<form class="q-vals" method="dialog"/);
  const old = script.match(/const old = (\/.+?\/)\.exec\(location\.hash\)/);
  assert.ok(old, '옛 주소(#quote-nail)를 읽는 줄');
  const pattern = vm.runInNewContext(old[1]);
  for (const kind of Object.keys(totals)) assert.equal(pattern.exec('#quote-' + kind)?.[1], kind);
  assert.equal(pattern.exec('#own-quote'), null);
});
