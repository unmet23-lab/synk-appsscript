/* 「가게 업무」의 그리기 도구와 요청 줄(renderer/solio-work-kit.mjs). 다시 그려도 적던 칸과 초점이 남는지, 요청이 차례대로 가고 낡은 판으로는 다른 대상에 적지 않는지 본다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { actOf, btn, createWorkLine, field, h, linkRow, listGroup, listRow, patch, qrBox, roving, T, tick } from '../renderer/solio-work-kit.mjs';

const stage = () => { const { window, document } = createMiniWindow(), host = document.createElement('div'); document.body.appendChild(host); return { window, document, host, draw: kids => patch(document, host, kids), at: f => host.querySelector(`[data-f="${f}"]`) }; };

test('달라진 곳만 고치고, 같은 열쇠의 마디는 자리를 옮겨도 그대로 쓴다', () => {
  const { host, draw } = stage(), row = (id, text) => h('p', { key: id }, text);
  draw([null, row('a', '하나'), false, [row('b', '둘'), undefined], '끝']);
  const [a, b] = host.querySelectorAll('p');
  assert.equal(host.textContent, '하나둘끝');
  draw([row('b', '둘째'), row('c', '셋'), row('a', '하나')]);
  assert.deepEqual([...host.querySelectorAll('p')].map(n => n.textContent), ['둘째', '셋', '하나']);
  assert.ok(host.querySelectorAll('p')[0] === b && host.querySelectorAll('p')[2] === a, '옮겨 앉은 마디를 새로 만들지 않는다');
  draw([row('a', '하나')]);
  assert.equal(host.childNodes.length, 1);
});
test('이름은 모두 wk-로 붙고, 없앤 속성은 지워진다', () => {
  const { host, draw } = stage();
  draw([h('div', { key: 'x', cls: 'row on', title: '가', style: { left: '3px' } })]);
  const el = host.firstChild;
  assert.equal(el.getAttribute('class'), 'wk-row wk-on');
  draw([h('div', { key: 'x', cls: '', style: {} })]);
  assert.ok(host.firstChild === el);
  assert.deepEqual([el.getAttribute('class'), el.getAttribute('title')], [null, null]);
});
test('다시 그려도 적던 글과 초점이 그대로다. 같은 값을 다시 넣지 않는다', () => {
  const { document, host, draw, at } = stage(), view = (v, extra) => [extra ? h('p', { key: 'new' }, '새 줄') : null, h('div', { key: 'fs' }, field('q|memo', '메모', v))];
  draw(view(''));
  const el = at('q|memo');
  let sets = 0;
  const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(el)), 'value') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
  Object.defineProperty(el, 'value', { configurable: true, get() { return proto.get.call(this); }, set(v) { sets++; proto.set.call(this, v); } });
  el.focus();
  el.value = '한글';
  sets = 0;
  draw(view('한글', true));
  assert.ok(at('q|memo') === el && document.activeElement === el);
  assert.equal(sets, 0, '값이 같으면 건드리지 않아야 한글 조합과 커서가 살아 있다');
  draw(view('지움'));
  assert.deepEqual([el.value, sets], ['지움', 1]);
  assert.equal(host.querySelectorAll('p').length, 0);
});
test('금액 칸은 적는 동안 그대로 두고, 벗어나면 쉼표를 넣어 보인다', () => {
  const { draw, at } = stage(), view = v => [field('q|price', '가격', v, { num: true, unit: '원', max: 13 }), field('q|memo', '메모', '')];
  draw(view('42000'));
  assert.equal(at('q|price').value, '42,000');
  at('q|price').focus();
  at('q|price').value = '42,0001';
  draw(view('42,0001'));
  assert.equal(at('q|price').value, '42,0001', '적는 동안에는 칸을 고치지 않는다');
  at('q|memo').focus();
  draw(view('42,0001'));
  assert.equal(at('q|price').value, '420,001');
  draw(view('4만원'));
  assert.equal(at('q|price').value, '4만원', '숫자가 아니면 적은 그대로 둔다');
  assert.equal(at('q|price').getAttribute('maxlength'), '17', '쉼표 몫을 더한다');
  draw([field('q|by', '얼마나', '1000', { num: true, unit: '개', max: 4 }), field('q|unit', '단위', '일', { options: [['일', '일']], note: '하루는 24시간입니다.' })]);
  assert.deepEqual([at('q|by').value, at('q|by').getAttribute('maxlength')], ['1,000', '5'], '단위가 원이 아니어도 쉼표가 든 채로 고칠 수 있다');
  assert.equal(at('q|unit').getAttribute('aria-describedby'), 'n-q|unit', '고르는 칸의 안내도 읽어 준다');
});
test('단추와 줄은 누를 일과 읽어 줄 말을 함께 들고, 고른 줄이 없으면 첫 줄이 Tab을 받는다', () => {
  const { host, draw } = stage(), rows = on => [listGroup('g', '묶음', [{ id: 'a', title: '가', sub: '1건' }, { id: 'b', title: '나', right: '3,000원', tone: 'bad' }].map(l => listRow(l, on === l.id)))];
  draw([btn('저장', { do: 'save', id: '1' }, { go: true, off: true }), ...rows('b')]);
  const save = host.querySelector('.wk-go');
  assert.deepEqual([save.getAttribute('aria-disabled'), actOf(save).do, save.textContent], ['true', 'save', '저장']);
  const tabs = () => [...host.querySelectorAll('[data-row]')].map(x => x.getAttribute('tabindex'));
  assert.deepEqual(tabs(), ['-1', '0']);
  draw(roving(rows('없는 줄')));
  assert.deepEqual(tabs(), ['0', '-1']);
  assert.deepEqual(T('12월 24일 42,000원').map(x => (typeof x === 'string' ? x : x.kids[0])), ['12', '월 ', '24', '일 ', '42,000', '원']);
  draw([tick('t|0', '챙기기', true)]);
  assert.equal(host.querySelector('input').checked, true);
});

test('QR은 이름이 있는 그림이고, 누르면 가는 줄은 단추다', () => {
  const { host, draw } = stage();
  draw([qrBox('M4 4h1v1h-1z', 29, '휴대폰으로 여는 QR'), linkRow('a', '딸기 케이크', '42,000원', { do: 'to' })]);
  const svg = host.querySelector('svg');
  assert.deepEqual([svg.getAttribute('role'), svg.getAttribute('aria-label'), svg.getAttribute('viewBox'), svg.namespaceURI, [...svg.childNodes].map(x => `${x.tagName.toLowerCase()} ${x.getAttribute('fill')}`)], ['img', '휴대폰으로 여는 QR', '0 0 29 29', 'http://www.w3.org/2000/svg', ['rect #ffffff', 'path #0a0a0a']]);
  assert.deepEqual([...host.querySelectorAll('.wk-lk')].map(x => `${x.tagName} ${actOf(x)?.do || ''}`), ['BUTTON to']);
});

/* ── 요청 줄 ── */
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); return { p, ok, no }; };
const turn = () => new Promise(r => setTimeout(r, 0));
test('요청은 한 줄로 차례대로 가고, 앞 답의 판 번호를 다음 요청에 싣는다', async () => {
  const sent = [], gates = [later(), later(), later()];
  let n = 0;
  const line = createWorkLine({ api: () => ({ snapshot: async () => ({ ok: true, data: { revision: 'r0', cards: [] } }), run: async a => { sent.push(a); const i = n++; await gates[i].p; return { ok: true, revision: `r${i + 1}`, model: { shop: 's' }, data: { revision: `r${i + 1}`, cards: [] } }; } }) });
  gates[0].ok();
  await line.open();
  const one = line.studio('daily', { a: 1 }), two = line.studio('daily', { b: 2 });
  await turn();
  assert.equal(sent.length, 2, '앞 답이 오기 전에는 다음 요청을 보내지 않는다');
  gates[1].ok();
  await one;
  gates[2].ok();
  await two;
  assert.deepEqual(sent.map(a => a.revision), ['r0', 'r1', 'r2']);
  assert.deepEqual(sent.map(a => JSON.parse(a.payload).cmd), ['open', 'daily', 'daily']);
  assert.equal(line.busy, false);
});
test('휴대폰 연결을 묻는 일은 저장을 기다리지 않고, 답을 자료로 받지 않는다', async () => {
  const gate = later(), sent = [], seen = [];
  const line = createWorkLine({ onChange: x => seen.push(x), api: () => ({ snapshot: async () => ({ ok: true, data: { revision: 'a', cards: [] } }), run: async a => { const { cmd, value } = JSON.parse(a.payload); sent.push(`${value.op || cmd} ${a.revision}`); if (cmd === 'pair') return { ok: true, revision: 'a', response: { stage: 'scan' } }; if (cmd === 'daily') await gate.p; return { ok: true, revision: 'a', model: { shop: 's' } }; } }) });
  await line.open();
  const save = line.studio('daily', { op: 'save' });
  await turn();
  const n = seen.length;
  assert.deepEqual([await line.pair({ op: 'poll', ref: 'r' }), line.busy, seen.length], [{ stage: 'scan' }, true, n]);
  gate.ok();
  await save;
  assert.deepEqual(sent, ['open a', 'save a', 'poll a']);
});
const stale = { ok: false, code: 'STALE', message: '자료가 바뀌었습니다' };
function shopApi(rows) {
  const s = { revision: 'a', rows, sent: [], fail: 0 };
  s.api = { snapshot: async () => ({ ok: true, data: { revision: s.revision, cards: [] } }), run: async a => {
    const { cmd, value } = JSON.parse(a.payload);
    if (a.revision !== s.revision) return stale;
    if (cmd !== 'open') { s.sent.push(value); s.revision += '+'; }
    return { ok: true, revision: s.revision, model: { shop: 'k', daily: { ledger: { rows: s.rows } } } };
  } };
  return s;
}
test('판이 바뀌었어도 누른 대상이 그대로면 한 번 더 보내고, 대상이 바뀌었으면 적지 않고 알린다', async () => {
  const s = shopApi([{ id: 'a', paid: 0 }, { id: 'b', paid: 0 }]), line = createWorkLine({ api: () => s.api }), look = w => w.rows.find(r => r.id === 'a');
  await line.open();
  s.revision = 'x';
  s.rows = [{ id: 'a', paid: 0 }, { id: 'b', paid: 5 }];
  await line.studio('daily', { pay: 1 }, { look });
  assert.deepEqual(s.sent, [{ pay: 1 }], '다른 주문이 바뀐 것은 막지 않는다');
  s.revision = 'y';
  s.rows = [{ id: 'a', paid: 100 }, { id: 'b', paid: 5 }];
  await assert.rejects(line.studio('daily', { pay: 2 }, { look }), { code: 'CHANGED', message: /다시 눌러/ });
  assert.equal(s.sent.length, 1, '그사이 바뀐 주문에는 적지 않는다');
  s.revision = 'z';
  await assert.rejects(line.studio('daily', { file: 1 }, { look, again: false }), { code: 'CHANGED' }, '파일을 만드는 일은 저절로 다시 하지 않는다');
});
test('새로 읽는 동안 누른 일은, 읽고 나서 누른 대상이 그대로일 때만 보낸다', async () => {
  const s = shopApi([{ id: 'a', paid: 0 }, { id: 'b', paid: 0 }]), line = createWorkLine({ api: () => s.api }), look = w => w.rows.find(r => r.id === 'a');
  await line.open();
  s.rows = [{ id: 'a', paid: 0 }, { id: 'b', paid: 5 }];
  let read = line.open();
  await line.studio('daily', { pay: 1 }, { look });
  await read;
  s.rows = [{ id: 'a', paid: 100 }, { id: 'b', paid: 5 }];
  read = line.reload();
  await assert.rejects(line.studio('daily', { pay: 2 }, { look }), { code: 'CHANGED' });
  await read;
  await line.studio('daily', { pay: 3 }, { look });
  assert.deepEqual(s.sent, [{ pay: 1 }, { pay: 3 }]);
});
test('앞 계정의 일이 늦게 끝나도 지금 계정이 아직 읽고 있다는 것을 잊지 않는다', async () => {
  const gates = [later(), later()];
  let n = 0;
  const line = createWorkLine({ api: () => ({ snapshot: async () => ({ ok: true, data: { revision: 'a' } }), run: async () => { await gates[n++].p; return { ok: true, revision: 'b', model: { shop: 's' } }; } }) });
  const before = line.open().catch(e => e.code);
  await turn();
  line.reset();
  const after = line.open();
  await turn();
  gates[0].ok();
  assert.equal(await before, 'LATE');
  await turn();
  assert.equal(line.busy, true);
  gates[1].ok();
  await after;
  await turn();
  assert.equal(line.busy, false);
});
test('계정이 바뀐 뒤 온 늦은 답은 버리고, 앞 계정의 자료를 들고 있지 않는다', async () => {
  const gate = later(), seen = [];
  let gone = 0;
  const line = createWorkLine({ onChange: x => seen.push(x), onGone: () => gone++, api: () => ({ snapshot: async () => ({ ok: true, data: { revision: 'a' } }), run: async () => { await gate.p; return { ok: true, revision: 'b', model: { shop: '앞 계정' } }; } }) });
  const open = line.open();
  await turn();
  line.reset();
  const n = seen.length;
  gate.ok();
  await assert.rejects(open, { code: 'LATE' });
  assert.deepEqual([seen.length, line.data, line.model, gone], [n, null, null, 0]);
  const out = createWorkLine({ onGone: () => gone++, api: () => ({ snapshot: async () => ({ ok: false, code: 'AUTH_CHANGED', message: '계정이 바뀌었습니다' }) }) });
  await assert.rejects(out.open(), { code: 'AUTH_CHANGED' });
  assert.deepEqual([gone, out.data], [1, null]);
});
