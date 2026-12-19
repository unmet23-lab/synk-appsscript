// 시험용 작은 DOM(fixtures/mini-dom.mjs)의 마디를 통째로 견주다 깨져도 PC 메모리를 다 잡지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

// node:assert가 깨진 견주기를 글로 풀 때 쓰는 보기(Node lib/internal/assert/assertion_error.js의 inspectValue)
const AS_ASSERT = { compact: false, customInspect: false, depth: 1000, maxArrayLength: Infinity, showHidden: false, showProxy: false, sorted: true, getters: true };
const lines = value => inspect(value, AS_ASSERT).split('\n').length;
const LINKS = ['listeners', 'ownerDocument', 'parentNode', 'childNodes', 'active', 'defaultView', 'documentElement', 'head', 'body'];

test('마디를 통째로 견주다 깨져도 글이 짧다: 이어진 마디와 문서, 창을 따라가지 않는다', () => {
  const { document } = createMiniWindow();
  document.body.innerHTML = '<ul><li class="a">가</li><li class="a">나</li></ul><button id="b">누름</button>';
  const [one, two] = document.querySelectorAll('li'), button = document.querySelector('#b');
  button.addEventListener('click', () => {}); button.focus();
  // 이 짧은 화면도 예전에는 단추 하나가 수천 줄이었다. 긴 글의 차이를 찾게 두면 메모리를 다 잡으므로, 줄 수부터 보고 짧을 때만 일부러 깨 본다
  for (const node of [button, one, one.firstChild, document.body, document]) {
    assert.deepEqual(Object.keys(node).filter(key => LINKS.includes(key)), [], `${node.nodeName || node.nodeType}: 이어진 칸이 보인다`);
    assert.ok(lines(node) < 80, `${node.nodeName || node.nodeType}: ${lines(node)}줄`);
  }
  assert.match(inspect(button, AS_ASSERT), /tagName: 'BUTTON'/);
  assert.throws(() => assert.equal(document.activeElement, one), error => error.code === 'ERR_ASSERTION' && error.message.length < 8000);
  // 이어진 칸이 보이지 않아도 다른 마디는 다르다
  assert.deepEqual([...document.querySelectorAll('li')], [one, two]);
  assert.notDeepEqual(one, two);
});
