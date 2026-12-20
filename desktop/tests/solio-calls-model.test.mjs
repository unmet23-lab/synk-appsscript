// 휴대폰 통화 읽기의 화면 글(12-19 3판): 내 가게의 「전화 문의」 구역, 오늘 목록의 점검 봇 줄, 영업 봇 일지
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { callsSection, callsTodayRow, callsJournalRow, callsFailSay, allCallsStrings, CALLS_CONSENT, CALLS_TEXT } from '../renderer/solio-calls-model.mjs';
import { fromCalls, validateItem, buildTodayModel } from '../renderer/solio-today-list.mjs';
import { buildShop } from '../renderer/solio-shop-view.mjs';
import { officeLedgerAdd, journalOf } from '../renderer/solio-office-model.mjs';

const require = createRequire(import.meta.url);
const KEY = 'a'.repeat(16);
const on = (state, more = {}) => ({ ok: true, on: true, state, seen: 3, read: 2, skipped: 1, pending: 1, key: KEY, consent: CALLS_CONSENT, ...more });

test('켤 때 본 안내의 판은 본체와 같고, 화면 글에는 가운뎃점과 줄표가 없다', () => {
  assert.equal(CALLS_CONSENT, require('../src/solio-phone-calls.cjs').CALLS_CONSENT);
  for (const s of allCallsStrings()) assert.doesNotMatch(s, /[·—–]/, s);
  assert.equal(callsFailSay('AUTH_CHANGED'), '로그인한 계정이 바뀌어 저장하지 않았습니다.');
  assert.equal(callsFailSay('nope'), '하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
});

test('내 가게 구역: 쓸 수 없는 판이면 서지 않고, 꺼져 있으면 켜기와 그 자리 안내 표, 켜져 있으면 상태와 끄기', () => {
  assert.equal(callsSection(null), null);
  assert.equal(callsSection({ ok: false, code: 'NOT_AVAILABLE' }), null);
  assert.equal(callsSection({ ok: false, code: 'STORAGE' }).say, CALLS_TEXT.lost);
  const off = callsSection({ ok: true, on: false, state: 'off', key: KEY });
  assert.deepEqual([off.key, off.title, off.say, off.act.arg, off.form], ['calls', '전화 문의', CALLS_TEXT.off, 'calls:open', null]);
  const ask = callsSection({ ok: true, on: false, state: 'off', key: KEY }, { form: { open: true } });
  assert.equal(ask.act.arg, 'calls:close');
  assert.deepEqual(ask.form.table.map(r => r[0]), ['읽는 것', '받아쓰는 곳', '내려받는 것', '남기는 것', '휴대폰 준비']);
  assert.deepEqual(ask.form.acts, [{ label: '이대로 켜기', arg: 'calls:on', go: true }]);
  const ready = callsSection(on('ready'));
  assert.equal(ready.act.arg, 'calls:open');
  assert.deepEqual(ready.rows.map(r => [r.k, r.text]), [['phone', '연결되어 있습니다'], ['heard', '통화 2통을 받아썼습니다'], ['wait', '1통']]);
  // 손봐야 할 상태는 흐리게 두지 않는다
  const lost = callsSection(on('no-link', { read: 0, pending: 0 }));
  assert.deepEqual(lost.rows.map(r => [r.k, r.text, !!r.dim]), [['phone', '파일 탐색기에 보이지 않습니다', false], ['heard', CALLS_TEXT.heardNone, true]]);
  assert.equal(callsSection(on('no-stt')).rows.find(r => r.k === 'stt').dim, undefined);
  assert.equal(callsSection(on('checking')).say, CALLS_TEXT.checking);
  const stop = callsSection(on('ready'), { form: { open: true, busy: true, note: '이 PC에 저장하지 못했습니다.', fail: true } });
  assert.equal(stop.say, CALLS_TEXT.stopLead);
  assert.deepEqual(stop.form.acts, [{ label: '끄기', arg: 'calls:off', go: false }]);
  assert.deepEqual([stop.form.busy, stop.form.fail, stop.form.table.length], [true, true, 0]);
});

test('내 가게 차례: 전화 문의는 「솔리오가 쓰는 것」에서 지원사업 찾기 뒤에 서고, 판이 없으면 차례에도 없다', () => {
  const canon = { state: 'ready', snap: { canon: {} } };
  const with_ = buildShop({ canon, calls: { snap: on('ready') } });
  const uses = with_.nav.find(g => g.title === '솔리오가 쓰는 것');
  assert.ok(uses.items.some(i => i.key === 'calls'));
  assert.ok(with_.secs.some(s => s.key === 'calls'));
  const without = buildShop({ canon, calls: { snap: { ok: false, code: 'NOT_AVAILABLE' } } });
  assert.ok(!without.secs.some(s => s.key === 'calls'));
});

test('오늘 목록: 켜 둔 계정이 손봐야 할 상태일 때만 점검 봇 줄이 하나 서고, 상태가 바뀌면 지문이 바뀐다', () => {
  for (const snap of [null, { ok: false, code: 'STORAGE' }, { ok: true, on: false, state: 'off' }, on('ready'), on('checking'), on('getting', { percent: 40 })]) assert.equal(callsTodayRow(snap), null);
  const fps = new Set();
  for (const state of ['no-link', 'no-folder', 'no-stt', 'stt-offline', 'stt-space', 'other-account', 'storage']) {
    const [item] = fromCalls({ snap: on(state) });
    assert.deepEqual(validateItem(item), [], state);
    assert.deepEqual([item.id, item.src, item.band, item.bot], ['setup:calls-' + state, 'setup', 'setup', 'guard']);
    assert.deepEqual(item.detail.acts.map(a => [a.id, a.go]), [['look', true], ['later', false]]);
    assert.deepEqual(item.detail.acts[0].run, { open: { kind: 'shop-calls' } });
    fps.add(item.fp);
  }
  assert.equal(fps.size, 7);
  // 목록 전체에서도 그 줄이 그대로 선다
  const model = buildTodayModel({ calls: { snap: on('no-link') } });
  assert.ok(JSON.stringify(model.scene).includes('휴대폰이 PC에 보이지 않습니다'));
});

test('영업 봇 일지: 한 통 이상 받아쓰고 끝난 회차만 수와 함께 한 줄로 적고, 같은 회차는 한 번만 적는다', () => {
  const at = Date.now() - 60e3;
  assert.equal(callsJournalRow(on('ready')), null);
  assert.equal(callsJournalRow(on('ready', { last: { at, n: 0 } })), null);
  assert.equal(callsJournalRow({ ...on('ready', { last: { at, n: 2 } }), on: false }), null);
  const row = callsJournalRow(on('ready', { last: { at, n: 2 } }));
  assert.deepEqual(row, { b: 'guest', at, k: 'calls', n: 2 });
  const led = officeLedgerAdd(officeLedgerAdd(null, row), row);
  assert.equal(led.rows.length, 1);
  assert.ok(JSON.stringify(journalOf('guest', { ledger: led })).includes('휴대폰 통화 2통을 이 PC에서 받아썼습니다.'));
  assert.ok(!JSON.stringify(journalOf('guard', { ledger: led })).includes('휴대폰 통화'));
});

test('3판 검수 뒤: 받아쓰기가 준비되지 않아 밀린 녹음도 보이고, 저장소 문제에서도 방금 누른 단추의 실패 글이 남는다', () => {
  const noStt = callsSection(on('no-stt', { pending: 3 }));
  assert.deepEqual(noStt.rows.find(r => r.k === 'wait'), { k: 'wait', label: '기다리는 녹음', text: '3통' });
  const lost = callsSection({ ok: false, code: 'STORAGE' }, { form: { open: true, note: '이 PC에 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.', fail: true } });
  assert.equal(lost.say, CALLS_TEXT.lost);
  assert.deepEqual([lost.form.note, lost.form.fail, lost.form.acts.length], ['이 PC에 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.', true, 0]);
  assert.equal(callsSection({ ok: false, code: 'STORAGE' }).form, null);
  // 켜기 안내는 나중에 연락처에 저장한 번호의 옛 녹음도 읽는다는 것을 밝힌다
  assert.match(CALLS_TEXT.readLine, /저장 전 녹음은 읽습니다/);
});

test('3판 검수 뒤: 점검 봇 줄의 지문에는 그 상태가 시작된 때가 들어, 풀렸다가 다시 생기면 넘긴 줄도 다시 선다', () => {
  const a = fromCalls({ snap: on('no-link', { since: 1000 }) })[0], b = fromCalls({ snap: on('no-link', { since: 1000 }) })[0], c = fromCalls({ snap: on('no-link', { since: 5000 }) })[0];
  assert.equal(a.id, c.id);
  assert.equal(a.fp, b.fp);
  assert.notEqual(a.fp, c.fp);
});

test('4판: 받아쓰기 파일을 받는 동안 얼마나 받았는지 보이고, 받지 못하면 까닭과 할 일을 말한다', () => {
  const rows = (state, more) => Object.fromEntries(callsSection(on(state, more)).rows.map(r => [r.k, [r.text, !!r.dim]]));
  assert.deepEqual(rows('getting', { percent: 43 }), { phone: ['연결되어 있습니다', true], stt: ['받아쓰기 파일을 내려받는 중입니다 43%', true], heard: ['통화 2통을 받아썼습니다', true], wait: ['1통', true] });
  for (const percent of [undefined, 101, -1, '9']) assert.equal(rows('getting', { percent }).stt[0], '받아쓰기 파일을 내려받는 중입니다');
  assert.deepEqual(rows('stt-offline').stt, ['받아쓰기 파일을 내려받지 못했습니다', false]);
  assert.deepEqual(rows('stt-space').stt, ['저장 공간이 모자라 내려받지 못했습니다', false]);
  assert.deepEqual(rows('no-stt').phone, ['연결되어 있습니다', true]);
  assert.match(CALLS_TEXT.getLine, /약 190MB를 인터넷에서 한 번 내려받습니다/);
  assert.match(CALLS_TEXT.stopLead, /받아쓰기 파일도 함께 지웁니다/);
  assert.deepEqual(rows('ready', { busy: true }).stt, ['통화를 받아쓰는 중입니다', true]);
  assert.equal(rows('no-link', { busy: true }).stt, undefined);
});
