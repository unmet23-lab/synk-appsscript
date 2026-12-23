import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const source = fs.readFileSync(new URL('../renderer/estimate/estimate-ui.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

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
